import { describe, expect, test } from 'bun:test';

// upload.model imports config/s3, which validates the environment at import time.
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

const { UploadRequestSchema } = await import('./upload.model');

const validBody = { fileName: 'foto.jpg', contentType: 'image/jpeg' };

describe('UploadRequestSchema contentType', () => {
  test('rejects non-image MIME types', () => {
    for (const contentType of ['application/pdf', 'application/octet-stream', 'text/plain']) {
      expect(UploadRequestSchema.safeParse({ ...validBody, contentType }).success).toBe(false);
    }
  });

  test('accepts the five supported image MIME types', () => {
    for (const contentType of ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']) {
      expect(UploadRequestSchema.safeParse({ ...validBody, contentType }).success).toBe(true);
    }
  });
});

describe('UploadRequestSchema fileSize', () => {
  test('accepts exactly 5MB but rejects anything larger', () => {
    expect(UploadRequestSchema.safeParse({ ...validBody, fileSize: 5_242_880 }).success).toBe(true);
    expect(UploadRequestSchema.safeParse({ ...validBody, fileSize: 5_242_881 }).success).toBe(
      false
    );
  });

  test('rejects zero and non-integer file sizes', () => {
    expect(UploadRequestSchema.safeParse({ ...validBody, fileSize: 0 }).success).toBe(false);
    expect(UploadRequestSchema.safeParse({ ...validBody, fileSize: 1.5 }).success).toBe(false);
  });

  test('allows fileSize to be omitted', () => {
    expect(UploadRequestSchema.safeParse(validBody).success).toBe(true);
  });
});
