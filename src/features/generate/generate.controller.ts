import { Elysia } from 'elysia';

import { loggerPlugins } from '../../plugins/logger';
import { betterAuthPlugin } from '../../plugins/better-auth';
import { openApiPlugins } from '../../plugins/open-api';

import { AppError, toErrorResponse } from '../../shared/errors';

import { generateContent, getHistoryDetail, getUserHistory } from './services';
import { analyzeContentSchema, getHistoryDetailSchema, getHistorySchema } from './generate.docs';

type GenerateControllerDeps = {
  generateContent?: typeof generateContent;
  getUserHistory?: typeof getUserHistory;
  getHistoryDetail?: typeof getHistoryDetail;
  authPlugin?: Elysia;
};

export const createGenerateController = ({
  generateContent: generate = generateContent,
  getUserHistory: listHistory = getUserHistory,
  getHistoryDetail: readHistory = getHistoryDetail,
  authPlugin = betterAuthPlugin as unknown as Elysia,
}: GenerateControllerDeps = {}) =>
  new Elysia({
    name: 'Generate Controller',
    prefix: '/generate',
  })
    .use(loggerPlugins)
    .use(openApiPlugins)
    .use(authPlugin as unknown as typeof betterAuthPlugin)
    .post(
      '/from-image',
      async ({ body, user, set }) => {
        try {
          return await generate(user.id, body);
        } catch (err) {
          const error = toErrorResponse(err);
          set.status = error.status;
          return error;
        }
      },
      {
        ...analyzeContentSchema,
        auth: true,
      }
    )
    .get(
      '/history',
      async ({ query, user, set }) => {
        try {
          return await listHistory(user.id, query.limit);
        } catch (err) {
          const error = toErrorResponse(err);
          set.status = error.status;
          return error;
        }
      },
      {
        ...getHistorySchema,
        auth: true,
      }
    )
    .get(
      '/history/:id',
      async ({ params, user, set }) => {
        try {
          const result = await readHistory(user.id, params.id);

          if (!result) throw new AppError(404, 'NOT_FOUND', 'History not found');

          return result;
        } catch (err) {
          const error = toErrorResponse(err);
          set.status = error.status;
          return error;
        }
      },
      {
        ...getHistoryDetailSchema,
        auth: true,
      }
    );

export const contentGeneratorController = createGenerateController();
