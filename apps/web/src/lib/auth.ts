import { cookies } from 'next/headers';
import {
  createApiToken,
  eq,
  getDatabase,
  getUserByApiToken,
  getUserBySessionToken,
  schema,
  sha256,
} from '@twiggy/core';
import type { UserRow } from '@twiggy/core/db/schema';
import { ensureEnvLoaded } from './env';

export const SESSION_COOKIE = 'twiggy_session';

export async function getAuthedWebUser(request?: Request): Promise<UserRow | null> {
  ensureEnvLoaded();
  const { db } = getDatabase();

  if (request) {
    const authHeader = request.headers.get('authorization') ?? '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const raw = authHeader.slice(7).trim();
      if (raw) {
        const user = await getUserByApiToken(db, raw);
        if (user) return user;
      }
      return null;
    }
  }

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value;
  if (!sessionToken) return null;
  return getUserBySessionToken(db, sessionToken);
}

export async function withEphemeralMcpToken<T>(
  userId: string,
  fn: (token: string) => Promise<T>,
): Promise<T> {
  ensureEnvLoaded();
  const { db } = getDatabase();
  const { token } = await createApiToken(db, userId, {
    label: 'genie-ephemeral',
    ttlDays: 1,
  });
  try {
    return await fn(token);
  } finally {
    // Clean up ephemeral token so it doesn't clutter the user's token list
    await db
      .delete(schema.apiTokens)
      .where(eq(schema.apiTokens.tokenHash, sha256(token)))
      .catch(() => {});
  }
}
