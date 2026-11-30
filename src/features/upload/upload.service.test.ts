import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import type { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { describe, expect, test } from 'bun:test';

// upload.service imports config/s3, which validates the environment at import time.
// Seed the required keys before the dynamic import below.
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

const { BUCKET_NAME, REGION } = await import('../../config/s3');
const {
  buildPutObjectInput,
  getAccessUrl,
  getAccessUrlForUser,
  getPreSignedUpload,
  getUploadUrl,
} = await import('./upload.service');

type Signer = typeof getSignedUrl;
type SignedCall = { command: unknown; options?: { expiresIn?: number } };

const createSignerSpy = () => {
  const calls: SignedCall[] = [];
  const signer = (async (_client: unknown, command: unknown, options?: { expiresIn?: number }) => {
    calls.push({ command, options });
    return 'https://signed.example/file';
  }) as unknown as Signer;

  return { calls, signer };
};

describe('s3 configuration', () => {
  test('uses the required S3_REGION without a hardcoded fallback', async () => {
    const source = await Bun.file(new URL('../../config/s3.ts', import.meta.url)).text();

    expect(source).not.toContain('ap-southeast-1');
    expect(REGION).toBe('us-east-1');
  });
});

describe('getAccessUrlForUser', () => {
  test('presigns access for a file owned by the user', async () => {
    const result = await getAccessUrlForUser('user_1', 'users/user_1/x.jpg');

    expect(result).toEqual({
      accessUrl: expect.stringContaining('users/user_1/x.jpg'),
      fileKey: 'users/user_1/x.jpg',
      bucket: BUCKET_NAME,
      region: REGION,
    });
  });

  test('rejects a foreign fileKey before presigning it', async () => {
    const presigned: string[] = [];
    const presign = async (fileKey: string) => {
      presigned.push(fileKey);
      return { accessUrl: '', fileKey, bucket: 'test-bucket', region: 'us-east-1' };
    };

    const error = await getAccessUrlForUser('user_1', 'users/user_2/x.jpg', presign).catch(
      (err: unknown) => err
    );

    expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(presigned).toHaveLength(0);
  });
});

describe('buildPutObjectInput', () => {
  test('builds Bucket, Key and ContentType without ContentLength when fileSize is absent', () => {
    expect(buildPutObjectInput('users/user_1/x.jpg', 'image/jpeg')).toEqual({
      Bucket: BUCKET_NAME,
      Key: 'users/user_1/x.jpg',
      ContentType: 'image/jpeg',
    });
  });

  test('adds ContentLength when fileSize is provided', () => {
    expect(buildPutObjectInput('users/user_1/x.png', 'image/png', 524_288)).toEqual({
      Bucket: BUCKET_NAME,
      Key: 'users/user_1/x.png',
      ContentType: 'image/png',
      ContentLength: 524_288,
    });
  });
});

describe('getUploadUrl', () => {
  test('signs a PutObject command with the file metadata and a 300s expiry', async () => {
    const { calls, signer } = createSignerSpy();

    const url = await getUploadUrl('users/user_1/photo.jpg', 'image/jpeg', 524_288, signer);

    expect(url).toBe('https://signed.example/file');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBeInstanceOf(PutObjectCommand);
    expect((calls[0]?.command as PutObjectCommand).input).toMatchObject({
      Bucket: BUCKET_NAME,
      Key: 'users/user_1/photo.jpg',
      ContentType: 'image/jpeg',
      ContentLength: 524_288,
    });
    expect(calls[0]?.options?.expiresIn).toBe(300);
  });

  test('does not set ContentLength when fileSize is omitted', async () => {
    const { calls, signer } = createSignerSpy();

    await getUploadUrl('users/user_1/photo.png', 'image/png', undefined, signer);

    expect((calls[0]?.command as PutObjectCommand).input).toEqual({
      Bucket: BUCKET_NAME,
      Key: 'users/user_1/photo.png',
      ContentType: 'image/png',
    });
    expect(calls[0]?.options?.expiresIn).toBe(300);
  });
});

describe('getAccessUrl', () => {
  test('signs a GetObject command with Bucket/Key and a 3600s expiry', async () => {
    const { calls, signer } = createSignerSpy();

    const url = await getAccessUrl('users/user_1/photo.jpg', signer);

    expect(url).toBe('https://signed.example/file');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBeInstanceOf(GetObjectCommand);
    expect((calls[0]?.command as GetObjectCommand).input).toMatchObject({
      Bucket: BUCKET_NAME,
      Key: 'users/user_1/photo.jpg',
    });
    expect(calls[0]?.options?.expiresIn).toBe(3600);
  });
});

describe('getPreSignedUpload', () => {
  test('generates a user-scoped key and returns the configured bucket and region', async () => {
    const result = await getPreSignedUpload('user_1', 'image/jpeg', 'photo.jpg', 1024);

    expect(result.fileKey).toMatch(/^users\/user_1\/[\da-f-]+\.jpg$/);
    expect(result.uploadUrl).toContain(result.fileKey);
    expect(result).toMatchObject({ bucket: BUCKET_NAME, region: REGION });
  });

  test('falls back to the original file extension for unknown content types', async () => {
    const result = await getPreSignedUpload('user_1', 'application/x-custom', 'notes.txt');

    expect(result.fileKey).toMatch(/^users\/user_1\/[\da-f-]+\.txt$/);
  });

  test('falls back to bin when no extension can be derived', async () => {
    const result = await getPreSignedUpload('user_1', 'application/x-custom');

    expect(result.fileKey).toMatch(/^users\/user_1\/[\da-f-]+\.bin$/);
  });

  test('rejects a missing contentType', async () => {
    const error = await getPreSignedUpload('user_1', '').catch((err: unknown) => err);

    expect(error).toMatchObject({ message: 'contentType is required' });
  });
});
