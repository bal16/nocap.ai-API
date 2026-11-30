import { describe, expect, spyOn, test } from 'bun:test';
import { AppError } from '../../../shared/errors';
import type { GenerateRequest } from '../models/generate.model';

// index.ts loads fetcher/db/upload modules that validate env at import time.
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

const { aiService, chatAI, http } = await import('../../../config/fetcher');
const { callChatAI, generateContent, getUserHistory, getHistoryDetail } = await import('./index');

const aiJson = JSON.stringify({
  caption: { text: 'hello', alternatives: [] },
  songs: [],
  topics: [],
});

function chatResponse(text: string) {
  return {
    data: { candidates: [{ content: { parts: [{ text }] } }] },
  } as never;
}

function chatPayload(mockCalls: unknown[][]): {
  contents: { parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> }[];
} {
  return mockCalls[0]?.[1] as ReturnType<typeof chatPayload>;
}

async function captureError(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected function to throw');
}

function makeBody(fileKey: string): GenerateRequest {
  return {
    follower: 100,
    hour: 10,
    day: 1,
    caption_len: 20,
    hastag_count: 2,
    fileKey,
    tasks: ['caption', 'topics'],
    language: 'id',
  };
}

describe('callChatAI', () => {
  test('sends the mime type passed by the caller in inline_data', async () => {
    const postSpy = spyOn(chatAI, 'post').mockImplementation(() =>
      Promise.resolve(chatResponse(aiJson)) as never
    );

    try {
      const result = await callChatAI('prompt', 'BASE64', 'image/png');

      expect(result).toEqual(JSON.parse(aiJson));
      expect(chatPayload(postSpy.mock.calls).contents[0]?.parts[1]?.inline_data).toEqual({
        mime_type: 'image/png',
        data: 'BASE64',
      });
    } finally {
      postSpy.mockRestore();
    }
  });

  test('throws a 502 AI_EMPTY_RESPONSE AppError when the model returns no text', async () => {
    const postSpy = spyOn(chatAI, 'post').mockImplementation(() =>
      Promise.resolve(chatResponse('')) as never
    );

    try {
      const error = (await captureError(() =>
        callChatAI('prompt', 'BASE64', 'image/jpeg')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('AI_EMPTY_RESPONSE');
    } finally {
      postSpy.mockRestore();
    }
  });

  test('throws a 502 AI_INVALID_RESPONSE AppError for malformed AI output', async () => {
    const postSpy = spyOn(chatAI, 'post').mockImplementation(() =>
      Promise.resolve(chatResponse('not json')) as never
    );

    try {
      const error = (await captureError(() =>
        callChatAI('prompt', 'BASE64', 'image/jpeg')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('AI_INVALID_RESPONSE');
    } finally {
      postSpy.mockRestore();
    }
  });
});

describe('generateContent', () => {
  test('rejects a fileKey owned by a different user before requesting a signed URL', async () => {
    const error = (await captureError(() =>
      generateContent('user_1', makeBody('users/user_2/photo.jpg'))
    )) as AppError;

    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
  });

  test('uses the fileKey MIME type and the default limit of 8 topics', async () => {
    const analysisSpy = spyOn(aiService, 'post').mockImplementation(((url: string) =>
      Promise.resolve(
        url === '/analyze'
          ? { status: 200, data: { data: { isAppropriate: true, curation: {} } } }
          : { status: 200, data: { data: { likes: 12 } } }
      )) as never);
    const httpSpy = spyOn(http, 'get').mockImplementation(() =>
      Promise.resolve({ data: new Uint8Array([1]).buffer }) as never
    );
    const chatSpy = spyOn(chatAI, 'post').mockImplementation(() =>
      Promise.resolve(chatResponse(aiJson)) as never
    );
    try {
      const result = await generateContent('user_1', makeBody('users/user_1/photo.png'), {
        save: async () => {},
      });
      const payload = chatPayload(chatSpy.mock.calls);

      expect(result.imageUrl).toContain('photo.png');
      expect(payload.contents[0]?.parts[1]?.inline_data?.mime_type).toBe('image/png');
      expect(payload.contents[0]?.parts[0]?.text).toContain('MAXIMUM 8 items');
    } finally {
      analysisSpy.mockRestore();
      httpSpy.mockRestore();
      chatSpy.mockRestore();
    }
  });

  test('fails with PERSISTENCE_FAILED when saving the result fails', async () => {
    const analysisSpy = spyOn(aiService, 'post').mockImplementation(((url: string) =>
      Promise.resolve(
        url === '/analyze'
          ? { status: 200, data: { data: { isAppropriate: true, curation: {} } } }
          : { status: 200, data: { data: { likes: 12 } } }
      )) as never);
    const httpSpy = spyOn(http, 'get').mockImplementation(() =>
      Promise.resolve({ data: new Uint8Array([1]).buffer }) as never
    );
    const chatSpy = spyOn(chatAI, 'post').mockImplementation(() =>
      Promise.resolve(chatResponse(aiJson)) as never
    );

    try {
      const error = (await captureError(() =>
        generateContent('user_1', makeBody('users/user_1/photo.png'), {
          save: async () => {
            throw new Error('db is down');
          },
        })
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(500);
      expect(error.code).toBe('PERSISTENCE_FAILED');
    } finally {
      analysisSpy.mockRestore();
      httpSpy.mockRestore();
      chatSpy.mockRestore();
    }
  });
});

describe('history queries', () => {
  const presign = async (fileKey: string) => ({
    accessUrl: `https://example.com/${fileKey}`,
    fileKey,
    bucket: 'bucket',
    region: 'region',
  });

  test('applies the cursor, skips it and keeps one extra row', async () => {
    let findManyArgs: Record<string, unknown> = {};
    const db = {
      generatedContent: {
        findMany: (args: Record<string, unknown>) => {
          findManyArgs = args;
          return Promise.resolve([
            {
              id: 'a',
              fileKey: 'users/user_1/a.jpg',
              createdAt: new Date('2026-01-01T00:00:00.000Z'),
              engagement: { estimatedScore: 0.5 },
            },
          ]);
        },
      },
    };

    const result = await getUserHistory(
      'user_1',
      { limit: '2', cursor: 'previous-id' },
      { db: db as never, presign }
    );

    expect(findManyArgs).toMatchObject({
      where: { userId: 'user_1' },
      take: 3,
      skip: 1,
      cursor: { id: 'previous-id' },
    });
    expect(result.pageInfo).toEqual({ limit: 2, nextCursor: null, hasNextPage: false });
  });

  test('scopes history detail to the owner in the database query', async () => {
    let findFirstArgs: Record<string, unknown> = {};
    const db = {
      generatedContent: {
        findFirst: (args: Record<string, unknown>) => {
          findFirstArgs = args;
          return Promise.resolve(null);
        },
      },
    };

    const result = await getHistoryDetail('user_1', 'clx123', {
      db: db as never,
      presign,
    });

    expect(result).toBeNull();
    expect(findFirstArgs.where).toEqual({ id: 'clx123', userId: 'user_1' });
  });
});
