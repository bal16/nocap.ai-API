import app from './app';
import { env } from './shared/env';
import { logger } from './plugins/logger';

app.listen(env.PORT);

logger.info(
  `🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port} (${env.NODE_ENV})`
);
