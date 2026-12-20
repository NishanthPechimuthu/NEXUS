import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const boolFromString = z
  .string()
  .optional()
  .transform((val) => val === 'true' || val === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  TOTP_ENCRYPTION_KEY: z.string().length(64).regex(/^[0-9a-fA-F]{64}$/).optional(),
  DEVICE_SECRET_ENCRYPTION_KEY: z.string().length(64).regex(/^[0-9a-fA-F]{64}$/).optional(),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  PAIRING_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  COMMAND_TTL_SECONDS: z.coerce.number().int().min(15).max(300).default(60),
  HEARTBEAT_OFFLINE_THRESHOLD_SECONDS: z.coerce.number().int().min(15).max(3600).default(90),
  HEARTBEAT_STALE_THRESHOLD_SECONDS: z.coerce.number().int().min(10).max(1800).default(45),
  METRIC_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: boolFromString,
  SMTP_USER: z.string().optional(),
  SMTP_APP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  ALLOW_DEMO_SEED: boolFromString,
  DEMO_ADMIN_EMAIL: z.string().email().default('demo-owner@nexus.local'),
  DEMO_ADMIN_PASSWORD: z.string().optional(),
  DEMO_SHOWCASE_EMAIL: z.string().email().optional(),
  PQ_MODE: z.enum(['auto', 'disabled', 'hybrid-ml-kem-768-required']).default('auto'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

const raw = parsed.data;

if (raw.NODE_ENV === 'production') {
  const requiredInProd = [
    'MONGODB_URI',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'TOTP_ENCRYPTION_KEY',
    'DEVICE_SECRET_ENCRYPTION_KEY',
  ];
  const missing = requiredInProd.filter((k) => !raw[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
}

export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: Array.from(
    new Set([
      ...raw.CORS_ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      raw.APP_ORIGIN,
      ...(raw.NODE_ENV === 'development'
        ? ['http://localhost:5173', 'http://127.0.0.1:5173']
        : []),
    ])
  ),
  jwtAccessSecret:
    raw.JWT_ACCESS_SECRET || 'dev-only-access-secret-not-for-production-use-000001',
  jwtRefreshSecret:
    raw.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-not-for-production-use-000002',
  totpEncryptionKeyHex:
    raw.TOTP_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  deviceSecretEncryptionKeyHex:
    raw.DEVICE_SECRET_ENCRYPTION_KEY ||
    'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
  smtpConfigured: Boolean(raw.SMTP_USER && raw.SMTP_APP_PASSWORD && raw.SMTP_FROM),
};
