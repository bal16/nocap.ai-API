import { Elysia } from 'elysia';
import * as z from 'zod';

import { betterAuthPlugin } from './plugins/better-auth';
import { loggerPlugins } from './plugins/logger';
import { openApiPlugins } from './plugins/open-api';
import { corsPlugins } from './plugins/cors';
import { errorHandlerPlugin } from './plugins/error-handler';
import { createAiRateLimit } from './plugins/rate-limit';

import { uploadController } from './features/upload/upload.controller';
import { contentGeneratorController } from './features/generate/generate.controller';

export const createApp = () =>
  new Elysia()
    .use(errorHandlerPlugin)
    .use(corsPlugins)
    .use(loggerPlugins)
    .use(betterAuthPlugin)
    .use(openApiPlugins)
    .use(createAiRateLimit())
    .use(uploadController)
    .use(contentGeneratorController)
    .get('/', () => 'NoCap.AI API is running!')
    .get(
      '/health',
      ({ log }) => {
        log.info('health endpoint accessed');

        return {
          message: 'ok',
        };
      },
      {
        detail: {
          summary: 'Test service health',
          description: 'Service is healthy',
          tags: ['Health'],
        },
        response: {
          200: z.object({
            message: z.string(),
          }),
        },
      }
    );

export default createApp();
