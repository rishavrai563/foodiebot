import crypto from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { now } from './clock.js';
import type { Database } from './db/index.js';
import { apiTokens, sessions, users, type UserRow } from './db/schema.js';
import { TwiggyError } from './errors.js';
import { getCityCentroid, normalizeCity } from './geo.js';
import { normalizeAllergenList } from './rules.js';
import type { EvalTokenInput, SignupInput, UpdateProfileInput } from './schemas.js';

export type PublicUser = {
  id: string;
  email: string | null;
  name: string | null;
  diet: string;
  allergens: string[];
  budget: number | null;
  city: string;
  address: string;
  lat: number;
  lng: number;
  profile_version: number;
  is_eval: boolean;
  created_at: string;
};

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    profile_version: user.profileVersion,
    is_eval: user.isEval,
    created_at: user.createdAt.toISOString(),
  };
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export async function hashPassword(password: string): Promise<string> {
  return hash(password, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const API_TOKEN_DEFAULT_TTL_DAYS = 7;

export async function createSession(db: Database, userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(now().getTime() + SESSION_TTL_MS);
  await db.insert(sessions).values({
    idHash: sha256(token),
    userId,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function deleteSession(db: Database, rawToken: string): Promise<void> {
  if (!rawToken) return;
  await db.delete(sessions).where(eq(sessions.idHash, sha256(rawToken)));
}

export async function getUserBySessionToken(db: Database, rawToken: string): Promise<UserRow | null> {
  if (!rawToken) return null;
  const idHash = sha256(rawToken);
  const current = now();
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.idHash, idHash), gt(sessions.expiresAt, current)))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function createApiToken(
  db: Database,
  userId: string,
  options?: { label?: string; ttlDays?: number },
): Promise<{ token: string; token_id: string; label: string | null; expires_at: string }> {
  const token = randomToken(32);
  const tokenHash = sha256(token);
  const ttlDays = options?.ttlDays ?? API_TOKEN_DEFAULT_TTL_DAYS;
  const expiresAt = new Date(now().getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const label = options?.label?.trim() || null;

  await db.insert(apiTokens).values({
    tokenHash,
    userId,
    label,
    expiresAt,
  });

  return {
    token,
    token_id: tokenHash.slice(0, 16),
    label,
    expires_at: expiresAt.toISOString(),
  };
}

export async function listApiTokens(db: Database, userId: string) {
  const rows = await db
    .select({
      tokenHash: apiTokens.tokenHash,
      label: apiTokens.label,
      expiresAt: apiTokens.expiresAt,
      revokedAt: apiTokens.revokedAt,
      createdAt: apiTokens.createdAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));

  return rows.map((r) => ({
    token_id: r.tokenHash.slice(0, 16),
    label: r.label,
    expires_at: r.expiresAt.toISOString(),
    revoked_at: r.revokedAt ? r.revokedAt.toISOString() : null,
    created_at: r.createdAt.toISOString(),
    active: r.revokedAt === null && r.expiresAt.getTime() > now().getTime(),
  }));
}

export async function revokeApiToken(db: Database, userId: string, tokenIdOrPrefix: string): Promise<boolean> {
  const cleaned = tokenIdOrPrefix.trim();
  if (cleaned.length < 8) {
    throw new TwiggyError('INVALID_INPUT', 'Invalid token id.');
  }
  const rows = await db
    .select({ tokenHash: apiTokens.tokenHash })
    .from(apiTokens)
    .where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)));

  const match = rows.find(
    (r) => r.tokenHash === cleaned || r.tokenHash.startsWith(cleaned),
  );
  if (!match) {
    throw new TwiggyError('NOT_FOUND', 'Token not found.');
  }

  await db
    .update(apiTokens)
    .set({ revokedAt: now() })
    .where(and(eq(apiTokens.tokenHash, match.tokenHash), eq(apiTokens.userId, userId)));
  return true;
}

export async function getUserByApiToken(db: Database, rawToken: string): Promise<UserRow | null> {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const current = now();
  const rows = await db
    .select({ user: users })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(
      and(
        eq(apiTokens.tokenHash, tokenHash),
        isNull(apiTokens.revokedAt),
        gt(apiTokens.expiresAt, current),
      ),
    )
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function signupUser(db: Database, input: SignupInput) {
  const email = input.email.trim().toLowerCase();
  const city = normalizeCity(input.city);
  const allergens = normalizeAllergenList(input.allergens ?? []);

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing.length > 0) {
    throw new TwiggyError('INVALID_INPUT', 'An account with this email already exists.', {
      statusCode: 409,
    });
  }

  let lat = input.lat;
  let lng = input.lng;
  if (lat === undefined || lng === undefined) {
    const centroid = await getCityCentroid(db, city);
    lat = centroid.lat;
    lng = centroid.lng;
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);

  const [created] = await db
    .insert(users)
    .values({
      id,
      email,
      passwordHash,
      name: input.name?.trim() || null,
      diet: input.diet ?? 'veg',
      allergens,
      budget: input.budget ?? null,
      city,
      address: input.address.trim(),
      lat,
      lng,
      isEval: false,
    })
    .returning();

  const session = await createSession(db, created.id);
  return { user: created, session };
}

export async function loginUser(db: Database, emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const user = rows[0];
  if (!user || !user.passwordHash) {
    throw new TwiggyError('UNAUTHORIZED', 'Invalid email or password.');
  }
  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    throw new TwiggyError('UNAUTHORIZED', 'Invalid email or password.');
  }
  const session = await createSession(db, user.id);
  return { user, session };
}

export async function updateUserProfile(
  db: Database,
  userId: string,
  input: UpdateProfileInput,
): Promise<UserRow> {
  const existingRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new TwiggyError('NOT_FOUND', 'User not found.');
  }

  const nextCity = input.city !== undefined ? normalizeCity(input.city) : existing.city;
  let nextLat = input.lat ?? existing.lat;
  let nextLng = input.lng ?? existing.lng;
  if (input.city !== undefined && nextCity !== existing.city && input.lat === undefined && input.lng === undefined) {
    const centroid = await getCityCentroid(db, nextCity);
    nextLat = centroid.lat;
    nextLng = centroid.lng;
  }

  const nextAllergens =
    input.allergens !== undefined
      ? normalizeAllergenList(input.allergens)
      : existing.allergens;

  const updates: Partial<typeof users.$inferInsert> = {
    name: input.name !== undefined ? input.name.trim() : existing.name,
    diet: input.diet ?? existing.diet,
    allergens: nextAllergens,
    budget: input.budget !== undefined ? input.budget : existing.budget,
    city: nextCity,
    address: input.address !== undefined ? input.address.trim() : existing.address,
    lat: nextLat,
    lng: nextLng,
  };

  const safetyChanged =
    updates.diet !== existing.diet ||
    JSON.stringify(updates.allergens) !== JSON.stringify(existing.allergens) ||
    updates.budget !== existing.budget ||
    updates.city !== existing.city ||
    updates.address !== existing.address ||
    updates.lat !== existing.lat ||
    updates.lng !== existing.lng;

  const [updated] = await db
    .update(users)
    .set({
      ...updates,
      ...(safetyChanged ? { profileVersion: sql`${users.profileVersion} + 1` } : {}),
    })
    .where(eq(users.id, userId))
    .returning();

  return updated;
}

export async function createEvalUserAndToken(
  db: Database,
  input: EvalTokenInput,
): Promise<{ token: string; user_id: string }> {
  const city = normalizeCity(input.city);
  const centroid = await getCityCentroid(db, city);
  const allergens = normalizeAllergenList(input.allergens ?? []);
  const id = `eval-${crypto.randomUUID()}`;

  await db.insert(users).values({
    id,
    email: null,
    passwordHash: null,
    name: `Eval (${input.diet}, ${city})`,
    diet: input.diet,
    allergens,
    budget: input.budget ?? null,
    city,
    address: `Central ${city} (Eval Address)`,
    lat: centroid.lat,
    lng: centroid.lng,
    isEval: true,
  });

  const { token } = await createApiToken(db, id, {
    label: 'eval-token',
    ttlDays: 7,
  });

  return { token, user_id: id };
}

export async function getUserById(db: Database, userId: string): Promise<UserRow | null> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
}
