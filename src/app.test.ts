import { describe, expect, test } from 'bun:test';

// app.ts validates the environment at import time, so seed the required keys first.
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

const appModule = await import('./app');

// The old app.ts listened on import; close that listener so tests never run a server.
const defaultApp = appModule.default;
if (defaultApp.server) await defaultApp.stop();

const { createApp } = appModule;

describe('createApp', () => {
  test('does not open a listener when the app is created', () => {
    const app = createApp();

    // Elysia reports "not listening" as null; older versions used undefined.
    expect(app.server === undefined || app.server === null).toBe(true);
  });

  test('serves the health endpoint', async () => {
    const app = createApp();
    const response = await app.handle(new Request('http://localhost/health'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'ok' });
  });

  test('serves the root endpoint', async () => {
    const app = createApp();
    const response = await app.handle(new Request('http://localhost/'));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('NoCap.AI API is running!');
  });

  test('rejects unauthenticated history requests', async () => {
    const app = createApp();
    const response = await app.handle(new Request('http://localhost/generate/history'));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      status: 401,
      message: 'Unauthorized',
      code: 'AUTH_REQUIRED',
    });
  });
});
