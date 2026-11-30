import * as z from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z
      .string()
      .default('3000')
      .refine((v) => /^\d+$/.test(v.trim()), 'PORT must be an integer')
      .transform((v) => Number.parseInt(v, 10))
      .refine((n) => n >= 1 && n <= 65_535, 'PORT must be between 1 and 65535'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    // CORS: comma-separated list of trusted origins
    TRUSTED_ORIGINS: z.string().optional(),

    // Auth-related configuration
    BETTER_AUTH_SECRET: z.string().min(1, 'BETTER_AUTH_SECRET is required').optional(),
    BETTER_AUTH_URL: z.string().min(1, 'BETTER_AUTH_URL is required').optional(),
    GEMINI_API_URL: z.string().min(1, 'GEMINI_API_URL is required'),
    GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
    ANALYSIS_API_URL: z.string().min(1, 'ANALYSIS_API_URL is required'),
    ANALYSIS_API_KEY: z.string().min(1, 'ANALYSIS_API_KEY is required'),
    GOOGLE_CLIENT_ID: z.string().min(1, 'GOOGLE_CLIENT_ID is required'),
    GOOGLE_CLIENT_SECRET: z.string().min(1, 'GOOGLE_CLIENT_SECRET is required'),

    // S3 configuration
    S3_REGION: z.string().min(1, 'S3_REGION is required'),
    S3_ENDPOINT: z.string().min(1, 'S3_ENDPOINT is required'),
    S3_BUCKET_NAME: z.string().min(1, 'S3_BUCKET_NAME is required'),
    S3_ACCESS_KEY_ID: z.string().min(1, 'S3_ACCESS_KEY_ID is required'),
    S3_SECRET_ACCESS_KEY: z.string().min(1, 'S3_SECRET_ACCESS_KEY is required'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') return;

    for (const key of ['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL'] as const) {
      if (!data[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required in production`,
        });
      }
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, unknown>): Env {
  const input: Record<string, unknown> = {
    ...raw,
    LOG_LEVEL:
      raw.LOG_LEVEL ?? ((raw.NODE_ENV ?? 'development') === 'development' ? 'debug' : 'info'),
  };
  const result = EnvSchema.safeParse(input);

  if (!result.success) {
    const msg = result.error.issues
      .map((err) => {
        const path = err.path.join('.');
        const val = path ? input[path] : undefined;
        return `${path}: ${err.message}${val !== undefined ? ` (got: ${JSON.stringify(val)})` : ''}`;
      })
      .join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }

  return result.data;
}

export type NodeEnv = Env['NODE_ENV'];

export function resolveCorsOrigin(
  nodeEnv: NodeEnv,
  trustedOrigins?: string
): string[] | true | false {
  const origins = (trustedOrigins ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length > 0) return [...new Set(origins)];

  return nodeEnv === 'production' ? false : true;
}

const ENV_KEYS = [
  'NODE_ENV',
  'PORT',
  'LOG_LEVEL',
  'DATABASE_URL',
  'TRUSTED_ORIGINS',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GEMINI_API_URL',
  'GEMINI_API_KEY',
  'ANALYSIS_API_URL',
  'ANALYSIS_API_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'S3_REGION',
  'S3_ENDPOINT',
  'S3_BUCKET_NAME',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const raw: Record<EnvKey, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((key) => [key, Bun.env[key] ?? process.env[key]])
) as Record<EnvKey, string | undefined>;

export const env: Env = parseEnv(raw);
