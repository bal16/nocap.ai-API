import { treaty } from '@elysiajs/eden';
import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';

import { AppError } from '../../src/shared/errors';
import { createTestApp } from '../helpers/create-test-app';

// src/app.ts validates the environment at import time, so seed the required keys first.
const requiredEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  PORT: '39871',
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

const { createApp } = await import('../../src/app');

// Mirrors betterAuthPlugin's 401 path so the unauthenticated case stays in-process.
const unauthenticatedAuthPlugin = new Elysia({ name: 'unauthenticated-auth' }).macro({
  auth: {
    resolve({ status }) {
      return status(401, {
        status: 401,
        message: 'Unauthorized',
        code: 'AUTH_REQUIRED',
      });
    },
  },
}) as unknown as Elysia;

const generateBody = {
  follower: 10,
  hour: 10,
  day: 1,
  caption_len: 20,
  hastag_count: 2,
  fileKey: 'users/user_1/x.jpg',
  tasks: ['curation', 'caption', 'songs', 'topics', 'engagement'],
};

describe('E2E routes via Eden treaty', () => {
  test('GET /health returns ok', async () => {
    const api = treaty(createApp());
    const { data, error } = await api.health.get();

    expect(error).toBeNull();
    expect(data).toEqual({ message: 'ok' });
  });

  test('GET /generate/history without a session returns AUTH_REQUIRED', async () => {
    const api = treaty(createTestApp({ authPlugin: unauthenticatedAuthPlugin }));
    const { error, response } = await api.generate.history.get();

    expect(response.status).toBe(401);
    expect(error).toMatchObject({
      status: 401,
      value: { status: 401, code: 'AUTH_REQUIRED' },
    });
  });

  test('POST /image/get-presign-url passes the authenticated user id', async () => {
    let receivedUserId: string | undefined;
    const api = treaty(
      createTestApp({
        getPreSignedUpload: async (userId, _contentType, fileName) => {
          receivedUserId = userId;
          return {
            uploadUrl: 'https://example.com/upload',
            fileKey: `users/${userId}/${fileName}`,
            bucket: 'test-bucket',
            region: 'us-east-1',
          };
        },
      })
    );

    const { data, error } = await api.image['get-presign-url'].post({
      fileName: 'x.jpg',
      contentType: 'image/jpeg',
    });

    expect(error).toBeNull();
    expect(receivedUserId).toBe('user_1');
    expect(data).toMatchObject({ fileKey: 'users/user_1/x.jpg' });
  });

  test('POST /generate/from-image returns content from the fake generator', async () => {
    const api = treaty(createTestApp());
    const { data, error } = await api.generate['from-image'].post(generateBody);

    expect(error).toBeNull();
    expect(data).toMatchObject({ caption: { text: 'hello' }, meta: { language: 'id' } });
  });

  test('POST /generate/from-image rejects an invalid body with VALIDATION_FAILED', async () => {
    const api = treaty(createTestApp());
    // Deliberately omit the required generation fields so Elysia validation rejects the body.
    const invalidBody = { fileKey: 'users/user_1/x.jpg' } as never;

    const { error, response } = await api.generate['from-image'].post(invalidBody);

    expect(response.status).toBe(422);
    expect(error).toMatchObject({
      status: 422,
      value: { status: 422, code: 'VALIDATION_FAILED' },
    });
  });

  test('POST /generate/from-image maps a generator AppError to its status and code', async () => {
    const api = treaty(
      createTestApp({
        generateContent: async () => {
          throw new AppError(502, 'ANALYSIS_SERVICE_DOWN', 'Analysis unavailable');
        },
      })
    );

    const { error, response } = await api.generate['from-image'].post(generateBody);

    expect(response.status).toBe(502);
    expect(error).toMatchObject({
      status: 502,
      value: { status: 502, code: 'ANALYSIS_SERVICE_DOWN', message: 'Analysis unavailable' },
    });
  });
});
