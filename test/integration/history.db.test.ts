import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import type { GenerateResponse } from '../../src/features/generate/models/generate.model';
import type { PrismaClient } from '../../prisma/generated/client';

// The service barrel imports modules that validate the environment at import time.
// Seed the same defaults as the other suites so the lazy import works in CI,
// where no .env file is checked out.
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

const dbTest = test.skipIf(!process.env.TEST_DATABASE_URL);

type Repository = typeof import('../../src/features/generate/services/history.repository');
type Services = typeof import('../../src/features/generate/services');

let prisma!: PrismaClient;
let saveGeneration!: Repository['saveGeneration'];
let getUserHistory!: Services['getUserHistory'];
let getHistoryDetail!: Services['getHistoryDetail'];

const createdUserIds: string[] = [];

beforeAll(async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) return;

  const [{ PrismaPg }, { PrismaClient }, repository, services] = await Promise.all([
    import('@prisma/adapter-pg'),
    import('../../prisma/generated/client'),
    import('../../src/features/generate/services/history.repository'),
    import('../../src/features/generate/services'),
  ]);

  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  await prisma.$connect();

  saveGeneration = repository.saveGeneration;
  getUserHistory = services.getUserHistory;
  getHistoryDetail = services.getHistoryDetail;
});

afterEach(async () => {
  if (!prisma) return;

  for (const id of createdUserIds.splice(0)) {
    await prisma.user.delete({ where: { id } });
  }
});

afterAll(async () => {
  if (prisma) await prisma.$disconnect();
});

async function seedUser() {
  const id = crypto.randomUUID();
  await prisma.user.create({
    data: { id, name: 'History test user', email: `${id}@example.com` },
  });
  createdUserIds.push(id);
  return id;
}

function makeResult(): GenerateResponse {
  return {
    imageUrl: 'https://example.com/image.jpg',
    curation: {
      isAppropriate: true,
      risk: 'high',
      notes: 'reviewed',
      labels: ['label-a'],
    },
    caption: { text: 'caption text', alternatives: ['alternative text'] },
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
}

describe('history against a real database', () => {
  dbTest(
    'saveGeneration stores content together with caption, curation and engagement',
    async () => {
      const userId = await seedUser();
      const fileKey = `users/${userId}/first.jpg`;

      await saveGeneration(prisma, userId, fileKey, makeResult());

      const content = await prisma.generatedContent.findFirst({
        where: { userId, fileKey },
        include: { caption: true, curation: true, engagement: true },
      });

      expect(content).not.toBeNull();
      expect(content?.userId).toBe(userId);
      expect(content?.caption?.text).toBe('caption text');
      expect(content?.curation?.isAppropriate).toBe(true);
      expect(content?.curation?.risk).toBe('high');
      expect(content?.engagement?.estimatedLikes).toBe(12);
    }
  );

  dbTest('getUserHistory paginates and exposes a usable nextCursor', async () => {
    const userId = await seedUser();

    for (const suffix of ['a', 'b', 'c']) {
      await saveGeneration(prisma, userId, `users/${userId}/${suffix}.jpg`, makeResult());
    }

    const firstPage = await getUserHistory(userId, { limit: '2' }, { db: prisma });

    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.pageInfo.hasNextPage).toBe(true);
    expect(firstPage.pageInfo.nextCursor).toBeTruthy();

    const cursor = firstPage.pageInfo.nextCursor!;
    const secondPage = await getUserHistory(userId, { limit: '2', cursor }, { db: prisma });
    const firstPageIds = new Set(firstPage.items.map((item) => item.id));

    expect(secondPage.items[0]?.id ?? null).not.toBe(firstPage.items[0]?.id);
    expect(secondPage.items.some((item) => firstPageIds.has(item.id))).toBe(false);
  });

  dbTest("getHistoryDetail hides another user's content", async () => {
    const userId = await seedUser();
    const fileKey = `users/${userId}/detail.jpg`;

    await saveGeneration(prisma, userId, fileKey, makeResult());

    const content = await prisma.generatedContent.findFirst({ where: { userId, fileKey } });
    expect(content).not.toBeNull();

    const detail = await getHistoryDetail(crypto.randomUUID(), content!.id, { db: prisma });

    expect(detail).toBeNull();
  });
});
