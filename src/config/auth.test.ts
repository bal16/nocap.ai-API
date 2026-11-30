import { describe, expect, test } from 'bun:test';

// auth.ts validates the environment and builds the better-auth instance at
// import time, so seed the required keys before loading it.
const requiredEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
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

const { hashPassword, verifyPassword } = await import('./auth');

describe('password hashing', () => {
  test('hashPassword returns a hash that verifyPassword accepts with the right password', async () => {
    const hash = await hashPassword('secret-ku');

    expect(typeof hash).toBe('string');
    expect(hash).not.toBe('secret-ku');
    expect(await verifyPassword({ password: 'secret-ku', hash })).toBe(true);
  });

  test('verifyPassword rejects a wrong password', async () => {
    const hash = await hashPassword('secret-ku');

    expect(await verifyPassword({ password: 'password-salah', hash })).toBe(false);
  });
});
