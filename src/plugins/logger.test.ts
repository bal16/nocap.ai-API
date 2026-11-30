import { describe, expect, test } from 'bun:test';

// logger.ts validates the environment at module load, so seed the required
// keys before importing it.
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

const { buildLoggerOptions } = await import('./logger');

describe('buildLoggerOptions', () => {
  test('enables pino-pretty with colorize in development', () => {
    expect(buildLoggerOptions('development', 'debug')).toEqual({
      level: 'debug',
      transport: {
        target: 'pino-pretty',
        options: { colorize: true },
      },
    });
  });

  test('omits transport and keeps the configured level in production', () => {
    const options = buildLoggerOptions('production', 'info');

    expect(options).toEqual({ level: 'info' });
    expect(options).not.toHaveProperty('transport');
  });
});
