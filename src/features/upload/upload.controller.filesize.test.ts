import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';

// The controller imports env-validating config at module load.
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

const { createUploadController } = await import('./upload.controller');

const fakeAuthPlugin = new Elysia({ name: 'fake-auth-filesize' }).macro({
  auth: {
    resolve() {
      return { user: { id: 'user_1' } };
    },
  },
}) as unknown as Elysia;

describe('upload controller fileSize forwarding', () => {
  test('passes body.fileSize to the upload service', async () => {
    const calls: Array<{
      userId: string;
      contentType: string;
      fileName?: string;
      fileSize?: number;
    }> = [];

    const app = new Elysia().use(
      createUploadController({
        getPreSignedUpload: async (userId, contentType, fileName, fileSize) => {
          calls.push({ userId, contentType, fileName, fileSize });
          return {
            uploadUrl: 'https://example.com/upload',
            fileKey: `users/${userId}/x.jpg`,
            bucket: 'test-bucket',
            region: 'us-east-1',
          };
        },
        getPreSignedAccess: async (fileKey) => ({
          accessUrl: 'https://example.com/access',
          fileKey,
          bucket: 'test-bucket',
          region: 'us-east-1',
        }),
        authPlugin: fakeAuthPlugin,
      })
    );

    const response = await app.handle(
      new Request('http://localhost/image/get-presign-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName: 'x.jpg',
          contentType: 'image/jpeg',
          fileSize: 524_288,
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(calls).toEqual([
      { userId: 'user_1', contentType: 'image/jpeg', fileName: 'x.jpg', fileSize: 524_288 },
    ]);
  });
});
