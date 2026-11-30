import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';

// Controller imports env-validating config at module load.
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

const { createGenerateController } = await import('./generate.controller');
const { errorHandlerPlugin } = await import('../../plugins/error-handler');
const { AppError } = await import('../../shared/errors');

const fakeAuthPlugin = new Elysia({ name: 'fake-auth' }).macro({
  auth: {
    resolve() {
      return { user: { id: 'user_1' } };
    },
  },
}) as unknown as Elysia;

const successResult = {
  imageUrl: 'https://example.com/access',
  curation: { isAppropriate: true, risk: 'low', notes: '', labels: [] },
  caption: { text: 'hello', alternatives: [] },
  songs: [],
  topics: [],
  engagement: { estimatedScore: 0.5, estimatedLikes: 0, drivers: [], suggestions: [] },
  meta: { language: 'id', generatedAt: '2026-01-01T00:00:00.000Z' },
};

const historyListResult = {
  items: [
    {
      id: 'clx000000000000000000000',
      fileKey: 'users/user_1/x.jpg',
      imageUrl: 'https://example.com/access',
      engagement: { estimatedScore: 0.78 },
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  pageInfo: { limit: 20, nextCursor: null, hasNextPage: false },
};

const historyDetailResult = {
  item: {
    id: 'clx000000000000000000000',
    fileKey: 'users/user_1/x.jpg',
    imageUrl: 'https://example.com/access',
    curation: { isAppropriate: true, risk: 'low', notes: '', labels: [] },
    caption: { text: 'hello', alternatives: [] },
    songs: [],
    topics: [],
    engagement: {
      estimatedLikes: 10,
      estimatedScore: 0.78,
      drivers: [],
      suggestions: [],
    },
    meta: { language: 'id', generatedAt: '2026-01-01T00:00:00.000Z' },
  },
};

function createApp(overrides: {
  generateContent?: () => Promise<unknown>;
  getUserHistory?: () => Promise<unknown>;
  getHistoryDetail?: () => Promise<unknown>;
}) {
  return new Elysia().use(errorHandlerPlugin).use(
    createGenerateController({
      authPlugin: fakeAuthPlugin,
      generateContent: (overrides.generateContent ?? (async () => successResult)) as never,
      getUserHistory: (overrides.getUserHistory ??
        (async () => ({ items: [], pageInfo: {} }))) as never,
      getHistoryDetail: (overrides.getHistoryDetail ?? (async () => null)) as never,
    })
  );
}

function generateRequest() {
  return new Request('http://localhost/generate/from-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      follower: 10,
      hour: 10,
      day: 1,
      caption_len: 20,
      hastag_count: 2,
      fileKey: 'users/user_1/x.jpg',
    }),
  });
}

describe('generate controller', () => {
  test('returns the history list for the authenticated user', async () => {
    const response = await createApp({
      getUserHistory: async () => historyListResult,
    }).handle(new Request('http://localhost/generate/history'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(historyListResult);
  });

  test('returns a single history item by id', async () => {
    const response = await createApp({
      getHistoryDetail: async () => historyDetailResult,
    }).handle(new Request('http://localhost/generate/history/clx000000000000000000000'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(historyDetailResult);
  });

  test('maps a domain AppError to its documented status and code', async () => {
    const app = createApp({
      generateContent: async () => {
        throw new AppError(
          400,
          'IMAGE_FETCH_FAILED',
          'Image URL not accessible',
          'Ensure the image is publicly accessible or provide a valid signed URL.'
        );
      },
    });

    const response = await app.handle(generateRequest());

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      status: 400,
      message: 'Image URL not accessible',
      code: 'IMAGE_FETCH_FAILED',
      hint: 'Ensure the image is publicly accessible or provide a valid signed URL.',
    });
  });

  test('does not leak the message of an unexpected error', async () => {
    const app = createApp({
      generateContent: async () => {
        throw new Error('postgres password is hunter2');
      },
    });

    const response = await app.handle(generateRequest());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      status: 500,
      message: 'Internal Server Error',
      code: 'INTERNAL',
    });
  });

  test('maps an unavailable analysis service to 502', async () => {
    const app = createApp({
      generateContent: async () => {
        throw new AppError(502, 'ANALYSIS_SERVICE_DOWN', 'Analysis unavailable');
      },
    });

    const response = await app.handle(generateRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ status: 502, code: 'ANALYSIS_SERVICE_DOWN' });
  });

  test('returns generated content unchanged on success', async () => {
    const response = await createApp({}).handle(generateRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      caption: { text: 'hello' },
      meta: { language: 'id' },
    });
  });

  test('returns a coded 404 when history detail does not exist', async () => {
    const response = await createApp({}).handle(
      new Request('http://localhost/generate/history/clx000000000000000000000', {
        headers: {},
      })
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 404,
      message: 'History not found',
      code: 'NOT_FOUND',
    });
  });
});
