import { treaty } from '@elysiajs/eden';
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

const { auth } = await import('../../src/config/auth');
const { createApp } = await import('../../src/app');

type StubbedAuthApi = { getSession: () => Promise<unknown> };

const stubbedApi = auth.api as unknown as StubbedAuthApi;
const originalGetSession = auth.api.getSession;

// The auth macro is the only seam in createApp() that calls auth.api.getSession.
// better-auth's own /api/auth/get-session handler reads cookies directly and
// returns 200/null when unauthenticated, so expose the documented contract path
// on a protected test-local route to exercise that seam without touching a DB.
const createAuthApi = () => {
  const app = createApp().get(
    '/auth/get-session',
    ({ user, session }) => ({ user, session }),
    { auth: true }
  );

  return treaty(app);
};

describe('auth E2E', () => {
  test('returns the stubbed user for an authenticated session', async () => {
    stubbedApi.getSession = async () => ({
      user: { id: 'user_auth_e2e', email: 'e2e@example.com' },
      session: { id: 'sess_e2e' },
    });

    try {
      const api = createAuthApi();
      const response = await api.auth['get-session'].get();

      expect(response.status).toBe(200);
      expect(response.data).toMatchObject({ user: { id: 'user_auth_e2e' } });
    } finally {
      auth.api.getSession = originalGetSession;
    }
  });

  test('returns the documented 401 shape when no session exists', async () => {
    stubbedApi.getSession = async () => null;

    try {
      const api = createAuthApi();
      const response = await api.auth['get-session'].get();

      expect(response.status).toBe(401);
      expect(response.error?.value).toEqual({
        status: 401,
        message: 'Unauthorized',
        code: 'AUTH_REQUIRED',
      });
    } finally {
      auth.api.getSession = originalGetSession;
    }
  });
});
