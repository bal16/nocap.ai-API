import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';

import {
  AI_RATE_LIMIT_DURATION_MS,
  AI_RATE_LIMIT_MAX,
  AI_RATE_LIMIT_PATH,
  createAiRateLimit,
} from './rate-limit';

const createTestApp = () =>
  new Elysia()
    .use(createAiRateLimit({ max: 2, duration: 60_000 }))
    .post(AI_RATE_LIMIT_PATH, () => 'ok')
    .get('/health', () => 'ok');

type TestApp = ReturnType<typeof createTestApp>;

const generate = (app: TestApp, headers?: Record<string, string>) =>
  app.handle(
    new Request(`http://localhost${AI_RATE_LIMIT_PATH}`, {
      method: 'POST',
      headers,
    })
  );

describe('createAiRateLimit', () => {
  test('exposes the five requests per minute policy', () => {
    expect(AI_RATE_LIMIT_MAX).toBe(5);
    expect(AI_RATE_LIMIT_DURATION_MS).toBe(60_000);
    expect(AI_RATE_LIMIT_PATH).toBe('/generate/from-image');
  });

  test('allows the first two requests and rejects the third with a 429', async () => {
    const app = createTestApp();

    expect((await generate(app)).status).toBe(200);
    expect((await generate(app)).status).toBe(200);

    const rejected = await generate(app);

    expect(rejected.status).toBe(429);
    expect(await rejected.json()).toEqual({
      status: 429,
      message: 'Too Many Requests',
      code: 'RATE_LIMITED',
    });
  });

  test('does not count requests to other paths', async () => {
    const app = createTestApp();

    for (let i = 0; i < 6; i++) {
      const response = await app.handle(new Request('http://localhost/health'));

      expect(response.status).toBe(200);
    }
  });

  test('keeps separate buckets for different authorization tokens', async () => {
    const app = createTestApp();
    const bearerA = { authorization: 'Bearer A' };
    const bearerB = { authorization: 'Bearer B' };

    expect((await generate(app, bearerA)).status).toBe(200);
    expect((await generate(app, bearerA)).status).toBe(200);
    expect((await generate(app, bearerB)).status).toBe(200);
    expect((await generate(app, bearerB)).status).toBe(200);

    const rejectedA = await generate(app, bearerA);
    const rejectedB = await generate(app, bearerB);

    expect(rejectedA.status).toBe(429);
    expect(rejectedB.status).toBe(429);
  });
});
