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
const { errorHandlerPlugin } = await import('../../plugins/error-handler');

// Elysia's macro generics are invariant; the runtime plugin is what matters here.
const fakeAuthPlugin = new Elysia({ name: 'fake-auth' }).macro({
  auth: {
    resolve() {
      return { user: { id: 'user_1' } };
    },
  },
}) as unknown as Elysia;

function createFakes() {
  const uploadCalls: Array<{ userId: string; contentType: string; fileName?: string }> = [];
  const accessCalls: string[] = [];

  return {
    uploadCalls,
    accessCalls,
    getPreSignedUpload: async (userId: string, contentType: string, fileName?: string) => {
      uploadCalls.push({ userId, contentType, fileName });
      return {
        uploadUrl: 'https://example.com/upload',
        fileKey: `users/${userId}/x.jpg`,
        bucket: 'test-bucket',
        region: 'us-east-1',
      };
    },
    getPreSignedAccess: async (fileKey: string) => {
      accessCalls.push(fileKey);
      return {
        accessUrl: 'https://example.com/access',
        fileKey,
        bucket: 'test-bucket',
        region: 'us-east-1',
      };
    },
  };
}

function jsonPost(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('upload controller', () => {
  test('passes the authenticated user id to the upload service', async () => {
    const fakes = createFakes();
    const app = new Elysia().use(errorHandlerPlugin).use(
      createUploadController({
        getPreSignedUpload: fakes.getPreSignedUpload,
        getPreSignedAccess: fakes.getPreSignedAccess,
        authPlugin: fakeAuthPlugin,
      })
    );

    const response = await app.handle(
      jsonPost('/image/get-presign-url', { fileName: 'x.jpg', contentType: 'image/jpeg' })
    );

    expect(response.status).toBe(200);
    expect(fakes.uploadCalls).toEqual([
      { userId: 'user_1', contentType: 'image/jpeg', fileName: 'x.jpg' },
    ]);
  });

  test('rejects another user\'s fileKey before calling the access service', async () => {
    const fakes = createFakes();
    const app = new Elysia().use(errorHandlerPlugin).use(
      createUploadController({
        getPreSignedUpload: fakes.getPreSignedUpload,
        getPreSignedAccess: fakes.getPreSignedAccess,
        authPlugin: fakeAuthPlugin,
      })
    );

    const response = await app.handle(
      jsonPost('/image/get-access-url', { fileKey: 'users/user_2/x.jpg' })
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(fakes.accessCalls).toHaveLength(0);
  });

  test('returns one hour as the access URL expiration', async () => {
    const fakes = createFakes();
    const app = new Elysia().use(errorHandlerPlugin).use(
      createUploadController({
        getPreSignedUpload: fakes.getPreSignedUpload,
        getPreSignedAccess: fakes.getPreSignedAccess,
        authPlugin: fakeAuthPlugin,
      })
    );

    const response = await app.handle(
      jsonPost('/image/get-access-url', { fileKey: 'users/user_1/x.jpg' })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      fileKey: 'users/user_1/x.jpg',
      expiresIn: 3600,
    });
    expect(fakes.accessCalls).toEqual(['users/user_1/x.jpg']);
  });

  test('rejects a traversal fileKey even when it starts with the user prefix', async () => {
    const fakes = createFakes();
    const app = new Elysia().use(errorHandlerPlugin).use(
      createUploadController({
        getPreSignedUpload: fakes.getPreSignedUpload,
        getPreSignedAccess: fakes.getPreSignedAccess,
        authPlugin: fakeAuthPlugin,
      })
    );

    const response = await app.handle(
      jsonPost('/image/get-access-url', { fileKey: 'users/user_1/../user_2/x.jpg' })
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(fakes.accessCalls).toHaveLength(0);
  });
});
