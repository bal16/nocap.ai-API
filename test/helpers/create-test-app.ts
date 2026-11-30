import { Elysia } from 'elysia';

// Controller factories import env-validating config (logger, S3, auth) at module load.
const requiredEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  PORT: '39871',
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

const { errorHandlerPlugin } = await import('../../src/plugins/error-handler');
const { createUploadController } = await import('../../src/features/upload/upload.controller');
const { createGenerateController } =
  await import('../../src/features/generate/generate.controller');

// Elysia's macro generics are invariant; the runtime macro is what matters here.
export const fakeAuthPlugin = new Elysia({ name: 'test-auth' }).macro({
  auth: {
    resolve() {
      return { user: { id: 'user_1' } };
    },
  },
}) as unknown as Elysia;

export type TestAppOverrides = NonNullable<Parameters<typeof createUploadController>[0]> &
  NonNullable<Parameters<typeof createGenerateController>[0]>;

const defaultGetPreSignedUpload = async (
  userId: string,
  _contentType: string,
  originalFileName?: string
) => ({
  uploadUrl: 'https://example.com/upload',
  fileKey: `users/${userId}/${originalFileName ?? 'x.jpg'}`,
  bucket: 'test-bucket',
  region: 'us-east-1',
});

const defaultGetPreSignedAccess = async (fileKey: string) => ({
  accessUrl: 'https://example.com/access',
  fileKey,
  bucket: 'test-bucket',
  region: 'us-east-1',
});

const defaultGenerateContent = async () => ({
  imageUrl: 'https://example.com/access',
  curation: { isAppropriate: true, risk: 'low', notes: '', labels: [] },
  caption: { text: 'hello', alternatives: [] },
  songs: [],
  topics: [],
  engagement: { estimatedScore: 0.5, estimatedLikes: 0, drivers: [], suggestions: [] },
  meta: { language: 'id', generatedAt: '2026-01-01T00:00:00.000Z' },
});

const defaultGetUserHistory = async () => ({
  items: [],
  pageInfo: { limit: 20, nextCursor: null, hasNextPage: false },
});

const defaultGetHistoryDetail = async () => null;

/**
 * Builds an in-process app for Eden `treaty`: no listener, no network, no database.
 * `errorHandlerPlugin` is global and must be mounted before the controllers.
 */
export const createTestApp = (overrides: TestAppOverrides = {}) => {
  const authPlugin = overrides.authPlugin ?? fakeAuthPlugin;

  return new Elysia()
    .use(errorHandlerPlugin)
    .use(
      createUploadController({
        getPreSignedUpload: overrides.getPreSignedUpload ?? defaultGetPreSignedUpload,
        getPreSignedAccess: overrides.getPreSignedAccess ?? defaultGetPreSignedAccess,
        getAccessUrlForUser: overrides.getAccessUrlForUser,
        authPlugin,
      })
    )
    .use(
      createGenerateController({
        generateContent: overrides.generateContent ?? defaultGenerateContent,
        getUserHistory: overrides.getUserHistory ?? defaultGetUserHistory,
        getHistoryDetail: overrides.getHistoryDetail ?? defaultGetHistoryDetail,
        authPlugin,
      })
    );
};
