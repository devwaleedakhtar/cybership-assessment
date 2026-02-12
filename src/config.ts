import { z } from 'zod/v4';

const envSchema = z.object({
  UPS_CLIENT_ID: z.string().min(1, 'UPS_CLIENT_ID is required'),
  UPS_CLIENT_SECRET: z.string().min(1, 'UPS_CLIENT_SECRET is required'),
  UPS_ACCOUNT_NUMBER: z.string().min(1, 'UPS_ACCOUNT_NUMBER is required'),
  UPS_BASE_URL: z.url().default('https://wwwcie.ups.com'),
  PORT: z.coerce.number().default(3000),
});

export type EnvConfig = z.infer<typeof envSchema>;

let _config: EnvConfig | null = null;

/**
 * Parse and validate environment variables. Caches result after first call.
 * Throws on missing/invalid env vars with descriptive messages.
 */
export function getConfig(): EnvConfig {
  if (_config) return _config;
  _config = envSchema.parse(process.env);
  return _config;
}

/** Reset cached config -- useful for testing */
export function resetConfig(): void {
  _config = null;
}
