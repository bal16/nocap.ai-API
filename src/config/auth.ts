// Kept as an explicit import so Vercel's file tracer copies this transitive
// better-auth dependency into the serverless bundle (startup otherwise fails
// with "Cannot find package '@better-auth/telemetry'").
import '@better-auth/telemetry';

import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { openAPI, bearer } from 'better-auth/plugins';
import { prisma } from './db';
import { env, resolveCorsOrigin } from '../shared/env';
import { buildCookieAttributes } from '../shared/cookie';

const trustedOrigins = resolveCorsOrigin(env.NODE_ENV, env.TRUSTED_ORIGINS);

export const hashPassword = (input: string) => Bun.password.hash(input);

export const verifyPassword = ({ password, hash }: { password: string; hash: string }) =>
  Bun.password.verify(password, hash);

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),

  secret: env.BETTER_AUTH_SECRET,
  ...(env.BETTER_AUTH_URL ? { baseURL: env.BETTER_AUTH_URL } : {}),

  trustedOrigins: Array.isArray(trustedOrigins) ? trustedOrigins : [],

  advanced: {
    defaultCookieAttributes: buildCookieAttributes(env.NODE_ENV),
  },

  plugins: [openAPI(), bearer()],

  emailAndPassword: {
    enabled: true,
    password: {
      // Bun.password.hash/verify return Promises; better-auth accepts async functions.
      hash: hashPassword,
      verify: verifyPassword,
    },
  },

  socialProviders: {
    google: {
      prompt: 'select_account',
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
});
