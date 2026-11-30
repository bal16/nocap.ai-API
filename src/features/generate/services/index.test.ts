import { AxiosError } from 'axios';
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
const io = await import('./io');
const { serviceLogger } = await import('./utils');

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
  contents: {
    parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }>;
  }[];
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

const analysisResponse = { status: 200, data: { data: { isAppropriate: true, curation: {} } } };
const predictionResponse = { status: 200, data: { data: { likes: 12 } } };

type DepImpls = {
  design?: () => Promise<unknown>;
  prediction?: () => Promise<unknown>;
  image?: () => Promise<unknown>;
  chat?: () => Promise<unknown>;
};

function stubDeps({
  design = async () => analysisResponse,
  prediction = async () => predictionResponse,
  image = async () => 'BASE64',
  chat = async () => chatResponse(aiJson),
}: DepImpls = {}) {
  const designSpy = spyOn(io, 'getDesignAnalysis').mockImplementation(design as never);
  const predictionSpy = spyOn(io, 'getEngagementPrediction').mockImplementation(
    prediction as never
  );
  const imageSpy = spyOn(io, 'getImageAsBase64').mockImplementation(image as never);
  const chatSpy = spyOn(chatAI, 'post').mockImplementation(chat as never);

  return {
    designSpy,
    predictionSpy,
    imageSpy,
    chatSpy,
    restore() {
      designSpy.mockRestore();
      predictionSpy.mockRestore();
      imageSpy.mockRestore();
      chatSpy.mockRestore();
    },
  };
}

describe('callChatAI', () => {
  test('sends the mime type passed by the caller in inline_data', async () => {
    const postSpy = spyOn(chatAI, 'post').mockImplementation(
      () => Promise.resolve(chatResponse(aiJson)) as never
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
    const postSpy = spyOn(chatAI, 'post').mockImplementation(
      () => Promise.resolve(chatResponse('')) as never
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
    const postSpy = spyOn(chatAI, 'post').mockImplementation(
      () => Promise.resolve(chatResponse('not json')) as never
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
    const httpSpy = spyOn(http, 'get').mockImplementation(
      () => Promise.resolve({ data: new Uint8Array([1]).buffer }) as never
    );
    const chatSpy = spyOn(chatAI, 'post').mockImplementation(
      () => Promise.resolve(chatResponse(aiJson)) as never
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
    const httpSpy = spyOn(http, 'get').mockImplementation(
      () => Promise.resolve({ data: new Uint8Array([1]).buffer }) as never
    );
    const chatSpy = spyOn(chatAI, 'post').mockImplementation(
      () => Promise.resolve(chatResponse(aiJson)) as never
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

  test('requires a fileKey before doing any other work', async () => {
    const deps = stubDeps();

    try {
      const error = await captureError(() =>
        generateContent('user_1', { ...makeBody('users/user_1/photo.png'), fileKey: '' })
      );

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('fileKey is required');
      expect(deps.designSpy).not.toHaveBeenCalled();
      expect(deps.predictionSpy).not.toHaveBeenCalled();
    } finally {
      deps.restore();
    }
  });

  test('uses the fallback result and saves it when design analysis throws a plain error', async () => {
    const warnSpy = spyOn(serviceLogger, 'warn').mockImplementation(() => {});
    const deps = stubDeps({
      design: async () => {
        throw new Error('analysis exploded');
      },
    });
    const saved: Array<{ userId: string; fileKey: string }> = [];

    try {
      const result = await generateContent('user_1', makeBody('users/user_1/photo.png'), {
        save: async (_db, userId, fileKey) => {
          saved.push({ userId, fileKey });
        },
      });

      expect(result.curation.notes).toBe('Design analysis unavailable');
      expect(result.curation.labels).toEqual([]);
      expect(result.caption.text).toBe('');
      expect(result.songs).toEqual([]);
      expect(result.topics).toEqual([]);
      expect(result.engagement).toEqual({
        estimatedScore: 0.5,
        estimatedLikes: 0,
        drivers: [],
        suggestions: [],
      });
      expect(saved).toEqual([{ userId: 'user_1', fileKey: 'users/user_1/photo.png' }]);
      expect(deps.chatSpy).not.toHaveBeenCalled();
      expect(deps.imageSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith('Design analysis unavailable, proceeding without it');
    } finally {
      deps.restore();
      warnSpy.mockRestore();
    }
  });

  test('propagates an AppError from design analysis without saving', async () => {
    const analysisError = new AppError(502, 'ANALYSIS_SERVICE_DOWN', 'analysis down');
    const deps = stubDeps({
      design: async () => {
        throw analysisError;
      },
    });
    let saveCalls = 0;

    try {
      const error = await captureError(() =>
        generateContent('user_1', makeBody('users/user_1/photo.png'), {
          save: async () => {
            saveCalls += 1;
          },
        })
      );

      expect(error).toBe(analysisError);
      expect(saveCalls).toBe(0);
      expect(deps.chatSpy).not.toHaveBeenCalled();
    } finally {
      deps.restore();
    }
  });

  test('uses zero estimated likes when engagement prediction throws a plain error', async () => {
    const deps = stubDeps({
      prediction: async () => {
        throw new Error('predictor down');
      },
    });

    try {
      const result = await generateContent('user_1', makeBody('users/user_1/photo.png'), {
        save: async () => {},
      });

      expect(result.engagement.estimatedLikes).toBe(0);
      expect(deps.designSpy).toHaveBeenCalled();
      expect(deps.chatSpy).toHaveBeenCalled();
    } finally {
      deps.restore();
    }
  });

  test('propagates an AppError from engagement prediction without saving', async () => {
    const predictionError = new AppError(502, 'ANALYSIS_SERVICE_DOWN', 'prediction down');
    const deps = stubDeps({
      prediction: async () => {
        throw predictionError;
      },
    });
    let saveCalls = 0;

    try {
      const error = await captureError(() =>
        generateContent('user_1', makeBody('users/user_1/photo.png'), {
          save: async () => {
            saveCalls += 1;
          },
        })
      );

      expect(error).toBe(predictionError);
      expect(saveCalls).toBe(0);
      expect(deps.chatSpy).not.toHaveBeenCalled();
    } finally {
      deps.restore();
    }
  });

  test('logs and rethrows an AxiosError raised while calling the chatbot', async () => {
    const axiosError = new AxiosError('chatbot timeout', 'ETIMEDOUT', undefined, undefined, {
      status: 504,
      data: { error: 'timeout' },
    } as never);
    const deps = stubDeps({
      chat: async () => {
        throw axiosError;
      },
    });
    const errorSpy = spyOn(serviceLogger, 'error').mockImplementation(() => {});

    try {
      const error = await captureError(() =>
        generateContent('user_1', makeBody('users/user_1/photo.png'), { save: async () => {} })
      );

      expect(error).toBe(axiosError);
      expect(errorSpy).toHaveBeenCalledWith(
        { msg: 'chatbot timeout', status: 504, data: { error: 'timeout' } },
        'Chatbot API Error'
      );
      expect(errorSpy).toHaveBeenCalledWith(
        { err: axiosError },
        'Internal Error while calling Chat AI'
      );
    } finally {
      deps.restore();
      errorSpy.mockRestore();
    }
  });

  test('rethrows a plain error raised while calling the chatbot', async () => {
    const plainError = new Error('chatbot exploded');
    const deps = stubDeps({
      chat: async () => {
        throw plainError;
      },
    });
    const errorSpy = spyOn(serviceLogger, 'error').mockImplementation(() => {});

    try {
      const error = await captureError(() =>
        generateContent('user_1', makeBody('users/user_1/photo.png'), { save: async () => {} })
      );

      expect(error).toBe(plainError);
      expect(errorSpy).toHaveBeenCalledWith(
        { err: plainError },
        'Internal Error while calling Chat AI'
      );
      expect(errorSpy.mock.calls.filter(([, message]) => message === 'Chatbot API Error')).toEqual(
        []
      );
    } finally {
      deps.restore();
      errorSpy.mockRestore();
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

  test('returns only the requested page and a cursor when an extra row exists', async () => {
    const rows = ['a', 'b', 'c'].map((id) => ({
      id,
      fileKey: `users/user_1/${id}.jpg`,
      createdAt: new Date(`2026-01-0${'abc'.indexOf(id) + 1}T00:00:00.000Z`),
      engagement: { estimatedScore: 0.5 },
    }));
    let findManyArgs: Record<string, unknown> = {};
    const db = {
      generatedContent: {
        findMany: (args: Record<string, unknown>) => {
          findManyArgs = args;
          return Promise.resolve(rows);
        },
      },
    };
    const presigned: string[] = [];
    const presignSpy = async (fileKey: string) => {
      presigned.push(fileKey);
      return {
        accessUrl: `https://example.com/${fileKey}`,
        fileKey,
        bucket: 'bucket',
        region: 'region',
      };
    };

    const result = await getUserHistory(
      'user_1',
      { limit: '2' },
      {
        db: db as never,
        presign: presignSpy,
      }
    );

    expect(findManyArgs).toMatchObject({ where: { userId: 'user_1' }, take: 3 });
    expect(result.items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(result.items[0]?.imageUrl).toBe('https://example.com/users/user_1/a.jpg');
    expect(result.items[0]?.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(presigned).toEqual(['users/user_1/a.jpg', 'users/user_1/b.jpg']);
    expect(result.pageInfo).toEqual({ limit: 2, nextCursor: 'c', hasNextPage: true });
  });

  test('maps every related record in a history detail and presigns the image', async () => {
    const item = {
      id: 'clx123',
      fileKey: 'users/user_1/full.jpg',
      createdAt: new Date('2026-02-03T04:05:06.000Z'),
      curation: {
        isAppropriate: false,
        risk: 'high',
        notes: 'review needed',
        labels: [{ label: 'sensitive' }, { label: 'brand' }],
      },
      caption: {
        text: 'main caption',
        alternatives: [{ text: 'alt one' }, { text: 'alt two' }],
      },
      songs: [
        { title: 'Song A', artist: 'Artist A', reason: 'trending' },
        { title: 'Song B', artist: 'Artist B', reason: null },
      ],
      topics: [
        { topic: 'launch', confidence: 0.9 },
        { topic: 'lifestyle', confidence: null },
      ],
      engagement: {
        estimatedScore: 0.82,
        estimatedLikes: 321,
        drivers: [{ text: 'short caption' }, { text: 'trending audio' }],
        suggestions: [{ text: 'add a question' }],
      },
    };
    const db = {
      generatedContent: {
        findFirst: (args: Record<string, unknown>) => {
          expect(args.where).toEqual({ id: 'clx123', userId: 'user_1' });
          expect(args.include).toEqual({
            caption: { include: { alternatives: true } },
            curation: { include: { labels: true } },
            engagement: { include: { drivers: true, suggestions: true } },
            songs: true,
            topics: true,
          });
          return Promise.resolve(item);
        },
      },
    };
    const presigned: string[] = [];
    const presignSpy = async (fileKey: string) => {
      presigned.push(fileKey);
      return {
        accessUrl: `https://example.com/${fileKey}`,
        fileKey,
        bucket: 'bucket',
        region: 'region',
      };
    };

    const result = await getHistoryDetail('user_1', 'clx123', {
      db: db as never,
      presign: presignSpy,
    });

    expect(presigned).toEqual(['users/user_1/full.jpg']);
    expect(result).toEqual({
      item: {
        id: 'clx123',
        fileKey: 'users/user_1/full.jpg',
        imageUrl: 'https://example.com/users/user_1/full.jpg',
        curation: {
          isAppropriate: false,
          risk: 'high',
          notes: 'review needed',
          labels: ['sensitive', 'brand'],
        },
        caption: {
          text: 'main caption',
          alternatives: ['alt one', 'alt two'],
        },
        songs: [
          { title: 'Song A', artist: 'Artist A', reason: 'trending' },
          { title: 'Song B', artist: 'Artist B', reason: undefined },
        ],
        topics: [
          { topic: 'launch', confidence: 0.9 },
          { topic: 'lifestyle', confidence: undefined },
        ],
        engagement: {
          estimatedScore: 0.82,
          estimatedLikes: 321,
          drivers: ['short caption', 'trending audio'],
          suggestions: ['add a question'],
        },
        meta: { language: 'id', generatedAt: '2026-02-03T04:05:06.000Z' },
      },
    });
  });
});
