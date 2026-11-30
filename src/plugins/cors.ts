import { Elysia } from 'elysia';
import cors from '@elysiajs/cors';

import { env, resolveCorsOrigin } from '../shared/env';

export const corsPlugins = new Elysia({ name: 'cors' }).use(
  cors({
    origin: resolveCorsOrigin(env.NODE_ENV, env.TRUSTED_ORIGINS),
    credentials: true,
  })
);
