import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import * as z from 'zod';

// The plugin imports the logger, which validates the environment at module load.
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

const { errorHandlerPlugin } = await import('./error-handler');
const { AppError } = await import('../shared/errors');

function createApp() {
  return new Elysia()
    .use(errorHandlerPlugin)
    .get('/boom', () => {
      throw new Error('postgres password hunter2');
    })
    .get('/forbidden', () => {
      throw new AppError(403, 'FORBIDDEN', 'no access');
    })
    .get('/missing-history', () => {
      throw new AppError(404, 'NOT_FOUND', 'History not found');
    })
    .post('/validate', ({ body }) => body, {
      body: z.object({ n: z.number() }),
    });
}

describe('errorHandlerPlugin', () => {
  test('does not leak unexpected error messages', async () => {
    const response = await createApp().handle(new Request('http://localhost/boom'));

    expect(response.status).toBe(500);
    const body = await response.text();
    expect(body).not.toContain('hunter2');
    expect(JSON.parse(body)).toEqual({
      status: 500,
      message: 'Internal Server Error',
      code: 'INTERNAL',
    });
  });

  test('maps an AppError to its status, message and code', async () => {
    const response = await createApp().handle(new Request('http://localhost/forbidden'));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      status: 403,
      message: 'no access',
      code: 'FORBIDDEN',
    });
  });

  test('maps a validation failure to 422 VALIDATION_FAILED', async () => {
    const response = await createApp().handle(
      new Request('http://localhost/validate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ n: 'x' }),
      })
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      status: 422,
      message: 'Validation failed',
      code: 'VALIDATION_FAILED',
    });
  });

  test('keeps the domain message of an AppError with a 404 status', async () => {
    const response = await createApp().handle(new Request('http://localhost/missing-history'));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 404,
      message: 'History not found',
      code: 'NOT_FOUND',
    });
  });

  test('maps a malformed JSON body to 400 VALIDATION_FAILED', async () => {
    const response = await createApp().handle(
      new Request('http://localhost/validate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{n:',
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      status: 400,
      message: 'Malformed request',
      code: 'VALIDATION_FAILED',
    });
  });

  test('maps an unknown route to 404 NOT_FOUND', async () => {
    const response = await createApp().handle(new Request('http://localhost/does-not-exist'));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 404,
      message: 'Not Found',
      code: 'NOT_FOUND',
    });
  });
});
