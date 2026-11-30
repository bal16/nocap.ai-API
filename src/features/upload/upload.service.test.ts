import { describe, expect, test } from 'bun:test';

// upload.service imports config/s3, which validates the environment at import time.
// Seed the required keys before the dynamic import below.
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

const { buildPutObjectInput } = await import('./upload.service');

describe('buildPutObjectInput', () => {
  test('builds Bucket, Key and ContentType without ContentLength when fileSize is absent', () => {
    expect(buildPutObjectInput('users/user_1/x.jpg', 'image/jpeg')).toEqual({
      Bucket: 'test-bucket',
      Key: 'users/user_1/x.jpg',
      ContentType: 'image/jpeg',
    });
  });

  test('adds ContentLength when fileSize is provided', () => {
    expect(buildPutObjectInput('users/user_1/x.png', 'image/png', 524_288)).toEqual({
      Bucket: 'test-bucket',
      Key: 'users/user_1/x.png',
      ContentType: 'image/png',
      ContentLength: 524_288,
    });
  });
});
