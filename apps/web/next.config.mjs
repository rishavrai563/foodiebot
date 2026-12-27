import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const apiBase = (process.env.PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@twiggy/core'],
  serverExternalPackages: ['@node-rs/argon2', 'pg'],
  async rewrites() {
    return [
      { source: '/api/auth/:path*', destination: `${apiBase}/api/auth/:path*` },
      { source: '/api/me', destination: `${apiBase}/api/me` },
      { source: '/api/me/:path*', destination: `${apiBase}/api/me/:path*` },
      { source: '/api/restaurants', destination: `${apiBase}/api/restaurants` },
      { source: '/api/restaurants/:path*', destination: `${apiBase}/api/restaurants/:path*` },
      { source: '/api/cart', destination: `${apiBase}/api/cart` },
      { source: '/api/orders', destination: `${apiBase}/api/orders` },
      { source: '/api/orders/:path*', destination: `${apiBase}/api/orders/:path*` },
      { source: '/api/eval/:path*', destination: `${apiBase}/api/eval/:path*` },
      { source: '/health', destination: `${apiBase}/health` },
    ];
  },
};

export default nextConfig;
