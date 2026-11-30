import { describe, expect, spyOn, test } from 'bun:test';
import { AppError } from '../../../shared/errors';

// io.ts loads config/fetcher, which validates env at import time.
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

const { aiService, http } = await import('../../../config/fetcher');
const { getDesignAnalysis, getImageAsBase64 } = await import('./io');

async function captureError(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected function to throw');
}

describe('getImageAsBase64', () => {
  test('encodes the downloaded bytes as base64', async () => {
    const getSpy = spyOn(http, 'get').mockImplementation(
      () => Promise.resolve({ data: new Uint8Array([1, 2, 3]).buffer }) as never
    );

    try {
      expect(await getImageAsBase64('https://example.com/signed?token=abc')).toBe('AQID');
    } finally {
      getSpy.mockRestore();
    }
  });

  test('throws a 400 IMAGE_FETCH_FAILED AppError when the download fails', async () => {
    const getSpy = spyOn(http, 'get').mockImplementation(() => Promise.reject(new Error('boom')) as never);

    try {
      const error = (await captureError(() =>
        getImageAsBase64('https://example.com/signed?token=abc')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(400);
      expect(error.code).toBe('IMAGE_FETCH_FAILED');
    } finally {
      getSpy.mockRestore();
    }
  });
});

describe('getDesignAnalysis', () => {
  test('throws a 502 ANALYSIS_SERVICE_DOWN AppError when the analysis API fails', async () => {
    const postSpy = spyOn(aiService, 'post').mockImplementation(
      () => Promise.reject(new Error('boom')) as never
    );

    try {
      const error = (await captureError(() =>
        getDesignAnalysis('https://example.com/signed?token=abc')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
    } finally {
      postSpy.mockRestore();
    }
  });
});
