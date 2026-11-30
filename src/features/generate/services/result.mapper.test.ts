import { describe, expect, test } from 'bun:test';

// result.mapper imports utils, whose logger reads env at import time.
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

const { buildFinalResult } = await import('./result.mapper');

const generatedAt = '2026-01-01T00:00:00.000Z';
const imageUrl = 'https://example.com/users/user_1/x.jpg';

const designData = {
  status: 200,
  message: 'ok',
  data: {
    isAppropriate: true,
    curation: {
      clutter: { score: 1, message: 'clean' },
      balance: { score: 1, message: 'balanced' },
    },
  },
};

const baseArgs = {
  imageUrl,
  language: 'id',
  generatedAt,
  maxSongs: 5,
  maxTopics: 8,
};

describe('buildFinalResult', () => {
  test('builds a complete result when design analysis is unavailable', () => {
    const result = buildFinalResult({ ...baseArgs, designData: null });

    expect(result).toEqual({
      imageUrl,
      curation: {
        isAppropriate: true,
        risk: 'low',
        notes: 'Design analysis unavailable',
        labels: [],
      },
      caption: { text: '', alternatives: [] },
      songs: [],
      topics: [],
      engagement: {
        estimatedScore: 0.5,
        estimatedLikes: 0,
        drivers: [],
        suggestions: [],
      },
      meta: { language: 'id', generatedAt },
    });
  });

  test('merges design data, AI data and likes prediction on the success path', () => {
    const result = buildFinalResult({
      ...baseArgs,
      designData,
      aiData: {
        curation: { isAppropriate: false, risk: 'high', notes: 'review', labels: ['flag'] },
        caption: { text: 'caption', alternatives: ['alt'] },
        songs: [
          { title: 's1', artist: 'a1', reason: 'r1' },
          { title: 's2', artist: 'a2', reason: 'r2' },
          { title: 's3', artist: 'a3', reason: 'r3' },
        ],
        topics: [
          { topic: 't1', confidence: 0.9 },
          { topic: 't2', confidence: 0.8 },
        ],
        engagement: {
          estimatedLikes: 0,
          estimatedScore: 0.7,
          drivers: ['d'],
          suggestions: ['s'],
        },
      },
      likesPrediction: { status: 200, message: 'ok', data: { likes: 42 } },
      maxSongs: 2,
      maxTopics: 1,
    });

    expect(result).toEqual({
      imageUrl,
      curation: {
        isAppropriate: true,
        risk: 'high',
        notes: 'review',
        labels: ['flag'],
      },
      caption: { text: 'caption', alternatives: ['alt'] },
      songs: [
        { title: 's1', artist: 'a1', reason: 'r1' },
        { title: 's2', artist: 'a2', reason: 'r2' },
      ],
      topics: [{ topic: 't1', confidence: 0.9 }],
      engagement: {
        estimatedScore: 0.7,
        estimatedLikes: 42,
        drivers: ['d'],
        suggestions: ['s'],
      },
      meta: { language: 'id', generatedAt },
    });
  });

  test('applies defaults when the AI omits fields', () => {
    const result = buildFinalResult({
      ...baseArgs,
      designData: { ...designData, data: { ...designData.data, isAppropriate: false } },
    });

    expect(result.curation).toEqual({
      isAppropriate: true,
      risk: 'low',
      notes: '',
      labels: [],
    });
    expect(result.caption).toEqual({ text: '', alternatives: [] });
    expect(result.songs).toEqual([]);
    expect(result.topics).toEqual([]);
    expect(result.engagement).toEqual({
      estimatedScore: 0.5,
      estimatedLikes: 0,
      drivers: [],
      suggestions: [],
    });
  });

  test('keeps a false verdict when both analysis and AI agree', () => {
    const result = buildFinalResult({
      ...baseArgs,
      designData: { ...designData, data: { ...designData.data, isAppropriate: false } },
      aiData: { curation: { isAppropriate: false, risk: 'high', notes: '', labels: [] } },
    });

    expect(result.curation.isAppropriate).toBe(false);
  });

  test('defaults generatedAt to the current ISO timestamp', () => {
    const result = buildFinalResult({
      imageUrl,
      language: 'id',
      maxSongs: 5,
      maxTopics: 8,
      designData,
    });

    expect(result.meta.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  });
});
