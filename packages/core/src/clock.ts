export interface OpenHoursRestaurant {
  isOpen: boolean;
  openMin: number;
  closeMin: number;
}

/**
 * Single clock source for the entire backend.
 * Honours `EVAL_NOW` (ISO timestamp) when set.
 */
export function now(): Date {
  const override = process.env.EVAL_NOW?.trim();
  if (override) {
    const parsed = new Date(override);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

const istFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Minutes since midnight in Asia/Kolkata (0..1439).
 */
export function getIstMinutes(date: Date = now()): number {
  const parts = istFormatter.formatToParts(date);
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  // Intl can return 24 for midnight in some locales/engines
  const hour = hourRaw === 24 ? 0 : hourRaw;
  return hour * 60 + minute;
}

/**
 * Checks whether a timestamp falls within [openMin, closeMin) in Asia/Kolkata.
 * Handles windows that cross midnight (e.g. 18:00-02:00 -> openMin=1080, closeMin=120).
 */
export function withinHours(openMin: number, closeMin: number, date: Date = now()): boolean {
  if (openMin === closeMin) return true;
  const current = getIstMinutes(date);
  if (openMin < closeMin) {
    return current >= openMin && current < closeMin;
  }
  // Crosses midnight
  return current >= openMin || current < closeMin;
}

export function shouldEnforceHours(): boolean {
  const val = process.env.ENFORCE_HOURS?.trim().toLowerCase();
  if (val === 'false' || val === '0' || val === 'no') return false;
  return true;
}

export function isRestaurantOpen(restaurant: OpenHoursRestaurant, date: Date = now()): boolean {
  if (!restaurant.isOpen) return false;
  if (!shouldEnforceHours()) return true;
  return withinHours(restaurant.openMin, restaurant.closeMin, date);
}

export function getSimSpeed(): number {
  const raw = Number(process.env.SIM_SPEED ?? '10');
  return Number.isFinite(raw) && raw > 0 ? raw : 10;
}

export function getHighValueThreshold(): number {
  const raw = Number(process.env.HIGH_VALUE_INR ?? '2000');
  return Number.isFinite(raw) && raw >= 0 ? raw : 2000;
}
