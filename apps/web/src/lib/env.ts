import path from 'node:path';
import dotenv from 'dotenv';

let loaded = false;

export function ensureEnvLoaded() {
  if (loaded) return;
  loaded = true;
  // Works whether cwd is apps/web or repo root
  dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

export function getApiBaseUrl(): string {
  ensureEnvLoaded();
  return (process.env.PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
}
