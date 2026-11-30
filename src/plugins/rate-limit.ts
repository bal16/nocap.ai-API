import { rateLimit, type Options } from 'elysia-rate-limit';

export const AI_RATE_LIMIT_MAX = 5;
export const AI_RATE_LIMIT_DURATION_MS = 60_000;
export const AI_RATE_LIMIT_PATH = '/generate/from-image';

export const createAiRateLimit = (options: Partial<Options> = {}) =>
  rateLimit({
    duration: AI_RATE_LIMIT_DURATION_MS,
    max: AI_RATE_LIMIT_MAX,
    scoping: 'global',
    headers: true,
    skip: (request) => new URL(request.url).pathname !== AI_RATE_LIMIT_PATH,
    generator: (request, server) => {
      const auth = request.headers.get('authorization');

      if (auth) return `token:${auth}`;

      const ip = server?.requestIP?.(request)?.address ?? 'unknown';

      return `ip:${ip}`;
    },
    errorResponse: new Response(
      JSON.stringify({
        status: 429,
        message: 'Too Many Requests',
        code: 'RATE_LIMITED',
      }),
      {
        status: 429,
        headers: { 'content-type': 'application/json' },
      }
    ),
    ...options,
  });
