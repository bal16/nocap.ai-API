import { describe, expect, test } from 'bun:test';
import { AppError } from '../../../shared/errors';

// utils.ts pulls in the logger, which validates env at module load. Seed the
// required keys before importing it (same pattern as src/shared/env.test.ts).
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

const { parseAiResponse, failImageInaccessible, failAnalysisUnavailable, failAiEmpty } =
  await import('./utils');

function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected function to throw');
}

describe('parseAiResponse', () => {
  test('accepts a plain JSON object', () => {
    const ai = {
      curation: { isAppropriate: true, risk: 'low', notes: '', labels: ['clean'] },
      caption: { text: 'hello', alternatives: ['hi'] },
      songs: [{ title: 'Song', artist: 'Artist', reason: 'vibe' }],
      topics: [{ topic: 'travel', confidence: 0.9 }],
      engagement: { estimatedLikes: 10, estimatedScore: 0.8, drivers: [], suggestions: [] },
    };

    expect(parseAiResponse(JSON.stringify(ai))).toEqual(ai);
  });

  test('accepts a ```json fenced response', () => {
    const parsed: unknown = parseAiResponse('```json\n{"caption":{"text":"hello"}}\n```');

    expect(parsed).toEqual({ caption: { text: 'hello' } });
  });

  test('accepts a deep-partial object (caption only)', () => {
    const parsed: unknown = parseAiResponse('{"caption":{"text":"only caption"}}');

    expect(parsed).toEqual({ caption: { text: 'only caption' } });
  });

  test('rejects songs that are not an array with a 502 AI_INVALID_RESPONSE AppError', () => {
    const error = captureError(() => parseAiResponse('{"songs":{}}')) as AppError;

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('AI_INVALID_RESPONSE');
  });

  test('rejects malformed JSON with a 502 AI_INVALID_RESPONSE AppError', () => {
    const error = captureError(() => parseAiResponse('{"caption":')) as AppError;

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('AI_INVALID_RESPONSE');
  });
});

describe('typed error factories', () => {
  test('failImageInaccessible builds a 400 IMAGE_FETCH_FAILED AppError with a hint', () => {
    const error = failImageInaccessible();

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(400);
    expect(error.code).toBe('IMAGE_FETCH_FAILED');
    expect(error.message).toBe('Image URL not accessible');
    expect(error.hint).toBe(
      'Ensure the image is publicly accessible or provide a valid signed URL.'
    );
  });

  test('failAnalysisUnavailable builds a 502 ANALYSIS_SERVICE_DOWN AppError', () => {
    const error = failAnalysisUnavailable();

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
    expect(error.message).toBe(
      'Layanan Analisis Desain sedang tidak tersedia. Coba lagi nanti.'
    );
  });

  test('failAiEmpty builds a 502 AI_EMPTY_RESPONSE AppError', () => {
    const error = failAiEmpty();

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('AI_EMPTY_RESPONSE');
    expect(error.message).toBe('AI returns empty response');
  });
});
