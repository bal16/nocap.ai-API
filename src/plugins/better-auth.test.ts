import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';

// Importing the auth config validates env at module load, so seed the required
// keys first. No database connection is made: getSession is replaced below.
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

const { auth } = await import('../config/auth');
const { betterAuthPlugin } = await import('./better-auth');

describe('betterAuthPlugin', () => {
  test('returns the documented error shape when no session exists', async () => {
    const api = auth.api as unknown as { getSession: () => Promise<null> };
    const originalGetSession = auth.api.getSession;
    api.getSession = async () => null;

    try {
      const app = new Elysia()
        .use(betterAuthPlugin)
        .get('/protected', () => 'ok', { auth: true });

      const response = await app.handle(new Request('http://localhost/protected'));

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        status: 401,
        message: 'Unauthorized',
        code: 'AUTH_REQUIRED',
      });
    } finally {
      (auth.api as unknown as { getSession: typeof auth.api.getSession }).getSession =
        originalGetSession;
    }
  });
});
