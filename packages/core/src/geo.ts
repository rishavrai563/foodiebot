import { eq } from 'drizzle-orm';
import type { Database } from './db/index.js';
import { restaurants } from './db/schema.js';
import { TwiggyError } from './errors.js';

export const VALID_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type ValidCity = (typeof VALID_CITIES)[number];

const CITY_ALIASES: Record<string, ValidCity> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  hyderabad: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  pune: 'Pune',
};

export function normalizeCity(input: string): ValidCity {
  const key = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const resolved = CITY_ALIASES[key];
  if (!resolved) {
    throw new TwiggyError(
      'INVALID_INPUT',
      `Unknown city "${input}". Supported cities: ${VALID_CITIES.join(', ')}.`,
      { statusCode: 400 },
    );
  }
  return resolved;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function getTravelKmph(): number {
  const raw = Number(process.env.TRAVEL_KMPH ?? '25');
  return Number.isFinite(raw) && raw > 0 ? raw : 25;
}

export function getEtaBufferMin(): number {
  const raw = Number(process.env.ETA_BUFFER_MIN ?? '5');
  return Number.isFinite(raw) && raw >= 0 ? raw : 5;
}

export function computeTravelMinutes(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  travelKmph: number = getTravelKmph(),
): number {
  const distKm = haversineKm(lat1, lng1, lat2, lng2);
  if (distKm <= 0) return 0;
  return Math.ceil((distKm / travelKmph) * 60);
}

export function computeEtaMinutes(
  prepMinutes: number,
  travelMinutes: number,
  bufferMin: number = getEtaBufferMin(),
): number {
  return prepMinutes + travelMinutes + bufferMin;
}

export function computeDistanceEta(
  prepMinutes: number,
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  options?: { travelKmph?: number; bufferMin?: number },
): { travelMinutes: number; etaMinutes: number } {
  const travelMinutes = computeTravelMinutes(
    fromLat,
    fromLng,
    toLat,
    toLng,
    options?.travelKmph,
  );
  const etaMinutes = computeEtaMinutes(prepMinutes, travelMinutes, options?.bufferMin);
  return { travelMinutes, etaMinutes };
}

export async function getCityCentroid(
  db: Database,
  city: string,
): Promise<{ lat: number; lng: number }> {
  const normalized = normalizeCity(city);
  const rows = await db
    .select({ lat: restaurants.lat, lng: restaurants.lng })
    .from(restaurants)
    .where(eq(restaurants.city, normalized));
  if (rows.length === 0) {
    throw new TwiggyError('NOT_FOUND', `No restaurants found for city ${normalized}.`);
  }
  const sum = rows.reduce(
    (acc, row) => ({ lat: acc.lat + row.lat, lng: acc.lng + row.lng }),
    { lat: 0, lng: 0 },
  );
  return { lat: sum.lat / rows.length, lng: sum.lng / rows.length };
}
