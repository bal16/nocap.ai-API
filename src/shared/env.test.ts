import { describe, expect, test } from 'bun:test';

// env.ts validates the real environment at import time, so seed the required
// keys before loading it. Tests below only exercise the pure helpers.
const requiredEnv: Record<string, string> = {
  DATABASE_URL: 'postgres://localhost:5432/test',
  GEMINI_API_URL: 'http://localhost:8081/gemini',
  GEMINI_API_KEY: 'gemini-key',
  ANALYSIS_API_URL: 'http://localhost:8081/analysis',
  ANALYSIS_API_KEY: 'analysis-key',
  GOOGLE_CLIENT_ID: 'google-client-id',
  GOOGLE_CLIENT_SECRET: 'google-client-secret',
  S3_REGION: 'us-east-1',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET_NAME: 'test-bucket',
  S3_ACCESS_KEY_ID: 's3-access-key',
  S3_SECRET_ACCESS_KEY: 's3-secret-key',
};

for (const [key, value] of Object.entries(requiredEnv)) {
  if (!process.env[key]) process.env[key] = value;
}

const trustedOrigins = ' http://trusted.example , http://second.example ';
process.env.TRUSTED_ORIGINS = trustedOrigins;

const { parseEnv, resolveCorsOrigin } = await import('./env');

// Other test files may have imported env.ts already; load a fresh copy so this
// file's TRUSTED_ORIGINS value is the one captured at module evaluation time.
const envModulePath: string = './env?test=trusted-origins';
const { env } = await import(envModulePath);
const { buildCookieAttributes } = await import('./cookie');

const baseEnv = { ...requiredEnv } as Record<string, unknown>;

function captureError(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected function to throw');
}

describe('parseEnv', () => {
  test('rejects a PORT that is not a number', () => {
    const message = captureError(() => parseEnv({ ...baseEnv, PORT: 'abc' }));
    expect(message).toStartWith('Invalid environment:');
    expect(message).toContain('PORT must be an integer');
  });

  test('rejects a PORT outside 1..65535', () => {
    const message = captureError(() => parseEnv({ ...baseEnv, PORT: '70000' }));
    expect(message).toStartWith('Invalid environment:');
    expect(message).toContain('PORT must be between 1 and 65535');
  });

  test('applies defaults: PORT 3000, NODE_ENV development, LOG_LEVEL debug', () => {
    const env = parseEnv({ ...baseEnv });
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.LOG_LEVEL).toBe('debug');
  });

  test('requires BETTER_AUTH_SECRET and BETTER_AUTH_URL in production', () => {
    const message = captureError(() => parseEnv({ ...baseEnv, NODE_ENV: 'production' }));
    expect(message).toStartWith('Invalid environment:');
    expect(message).toContain('BETTER_AUTH_SECRET');
    expect(message).toContain('BETTER_AUTH_URL');
  });

  test('allows missing BETTER_AUTH_* in development', () => {
    const env = parseEnv({ ...baseEnv, NODE_ENV: 'development' });
    expect(env.BETTER_AUTH_SECRET).toBeUndefined();
    expect(env.BETTER_AUTH_URL).toBeUndefined();
  });

  test('ignores foreign keys such as ORIGIN, AUTH_BASE_PATH and unknown keys', () => {
    const parsed = parseEnv({
      ...baseEnv,
      ORIGIN: 'http://foreign.example',
      AUTH_BASE_PATH: '/foreign',
      COMPLETELY_UNKNOWN: 'value',
    });
    expect(parsed).not.toHaveProperty('ORIGIN');
    expect(parsed).not.toHaveProperty('AUTH_BASE_PATH');
    expect(parsed).not.toHaveProperty('COMPLETELY_UNKNOWN');
  });

  test('still requires DATABASE_URL, GEMINI_API_KEY, ANALYSIS_API_URL and S3 keys', () => {
    const raw = { ...baseEnv };
    delete raw.DATABASE_URL;
    delete raw.GEMINI_API_KEY;
    delete raw.ANALYSIS_API_URL;
    delete raw.S3_BUCKET_NAME;

    const message = captureError(() => parseEnv(raw));
    expect(message).toStartWith('Invalid environment:');
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('GEMINI_API_KEY');
    expect(message).toContain('ANALYSIS_API_URL');
    expect(message).toContain('S3_BUCKET_NAME');
  });
});

describe('resolveCorsOrigin', () => {
  test('keeps reading TRUSTED_ORIGINS from the environment', () => {
    expect(env.TRUSTED_ORIGINS).toBe(trustedOrigins);
    expect(resolveCorsOrigin(env.NODE_ENV, env.TRUSTED_ORIGINS)).toEqual([
      'http://trusted.example',
      'http://second.example',
    ]);
  });

  test('splits, trims and dedupes a trusted origin list', () => {
    expect(
      resolveCorsOrigin('production', ' http://a.com , http://b.com ,, http://a.com ')
    ).toEqual(['http://a.com', 'http://b.com']);
  });

  test('allows all origins in development when the list is empty', () => {
    expect(resolveCorsOrigin('development', undefined)).toBe(true);
  });

  test('disables cross-origin requests in production when the list is empty', () => {
    expect(resolveCorsOrigin('production', undefined)).toBe(false);
  });

  test('treats an empty or whitespace-only string as empty', () => {
    expect(resolveCorsOrigin('development', '')).toBe(true);
    expect(resolveCorsOrigin('production', '   ')).toBe(false);
  });
});

describe('buildCookieAttributes', () => {
  test('uses lax cookies without secure in development and test', () => {
    expect(buildCookieAttributes('development')).toEqual({ sameSite: 'lax', secure: false });
    expect(buildCookieAttributes('test')).toEqual({ sameSite: 'lax', secure: false });
  });

  test('uses none + secure cookies in production', () => {
    expect(buildCookieAttributes('production')).toEqual({ sameSite: 'none', secure: true });
  });
});
