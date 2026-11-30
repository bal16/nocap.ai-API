import { describe, expect, test } from 'bun:test';

const { saveGeneration } = await import('./history.repository');

const result = {
  imageUrl: 'https://example.com/access',
  curation: {
    isAppropriate: true,
    risk: 'high',
    notes: 'reviewed',
    labels: ['label-a'],
  },
  caption: { text: 'caption', alternatives: ['alt-1'] },
  songs: [{ title: 'song', artist: 'artist', reason: 'reason' }],
  topics: [{ topic: 'topic', confidence: 0.8 }],
  engagement: {
    estimatedScore: 0.7,
    estimatedLikes: 12,
    drivers: ['driver'],
    suggestions: ['suggestion'],
  },
  meta: { language: 'id', generatedAt: '2026-01-01T00:00:00.000Z' },
};

function createFakeDb(fail = false) {
  const calls: Array<{ model: string; method: string; data: unknown }> = [];
  const tx = {
    generatedContent: {
      create: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'generatedContent', method: 'create', data });
        if (fail) throw new Error('db is down');
        return { id: 'content_1' };
      },
    },
    caption: {
      create: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'caption', method: 'create', data });
        return { id: 'caption_1' };
      },
    },
    captionAlternative: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'captionAlternative', method: 'createMany', data });
        return { count: 1 };
      },
    },
    curation: {
      create: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'curation', method: 'create', data });
        return { id: 'curation_1' };
      },
    },
    curationLabel: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'curationLabel', method: 'createMany', data });
        return { count: 1 };
      },
    },
    engagement: {
      create: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'engagement', method: 'create', data });
        return { id: 'engagement_1' };
      },
    },
    engagementDriver: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'engagementDriver', method: 'createMany', data });
        return { count: 1 };
      },
    },
    engagementSuggestion: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'engagementSuggestion', method: 'createMany', data });
        return { count: 1 };
      },
    },
    songRecommendation: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'songRecommendation', method: 'createMany', data });
        return { count: 1 };
      },
    },
    topicRecommendation: {
      createMany: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'topicRecommendation', method: 'createMany', data });
        return { count: 1 };
      },
    },
  };

  let transactionCalls = 0;
  const db = {
    $transaction: async (fn: (client: typeof tx) => Promise<void>) => {
      transactionCalls += 1;
      return fn(tx);
    },
  };

  return {
    db,
    calls,
    get transactionCalls() {
      return transactionCalls;
    },
  };
}

describe('saveGeneration', () => {
  test('persists the whole result inside one transaction', async () => {
    const fake = createFakeDb();

    await saveGeneration(fake.db as never, 'user_1', 'users/user_1/x.jpg', result);

    expect(fake.transactionCalls).toBe(1);
    expect(fake.calls[0]).toEqual({
      model: 'generatedContent',
      method: 'create',
      data: { userId: 'user_1', fileKey: 'users/user_1/x.jpg' },
    });
    expect(fake.calls.map((call) => call.model)).toEqual([
      'generatedContent',
      'caption',
      'captionAlternative',
      'curation',
      'curationLabel',
      'engagement',
      'engagementDriver',
      'engagementSuggestion',
      'songRecommendation',
      'topicRecommendation',
    ]);
    expect(fake.calls.find((call) => call.model === 'songRecommendation')?.data).toEqual([
      { contentId: 'content_1', title: 'song', artist: 'artist', reason: 'reason' },
    ]);
  });

  test('propagates a database failure instead of swallowing it', async () => {
    const fake = createFakeDb(true);

    await expect(
      saveGeneration(fake.db as never, 'user_1', 'users/user_1/x.jpg', result)
    ).rejects.toThrow('db is down');
  });
});
