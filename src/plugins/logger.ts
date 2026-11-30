import { wrap } from '@bogeychan/elysia-logger';
import { Elysia } from 'elysia';
import pino from 'pino';
import { env } from '../shared/env';

export function buildLoggerOptions(
  nodeEnv: 'development' | 'test' | 'production',
  logLevel: string
) {
  return {
    level: logLevel,
    ...(nodeEnv === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true },
          },
        }
      : {}), // no pretty in production
  };
}

export const logger = pino(buildLoggerOptions(env.NODE_ENV, env.LOG_LEVEL));

export const loggerPlugins = new Elysia({ name: 'logger' }).use(
  wrap(logger, { autoLogging: true })
);
