import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import {
  BUCKET_NAME,
  EXPIRATION_TIME_ACCESS,
  EXPIRATION_TIME_UPLOAD,
  s3,
  REGION,
} from '../../config/s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { assertOwnedFileKey } from '../../shared/file-key';

// Optional injection seam: callers and tests can replace the AWS signer without
// changing any of the existing call signatures.
type Signer = typeof getSignedUrl;

export const getAccessUrl = async (fileKey: string, sign: Signer = getSignedUrl) => {
  const getCommand = new GetObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileKey,
  });

  return await sign(s3, getCommand, {
    expiresIn: EXPIRATION_TIME_ACCESS,
  });
};

export const buildPutObjectInput = (fileKey: string, contentType: string, fileSize?: number) => ({
  Bucket: BUCKET_NAME,
  Key: fileKey,
  ContentType: contentType,
  ...(fileSize ? { ContentLength: fileSize } : {}),
});

export const getUploadUrl = async (
  fileKey: string,
  contentType: string,
  fileSize?: number,
  sign: Signer = getSignedUrl
) => {
  const putCommand = new PutObjectCommand(buildPutObjectInput(fileKey, contentType, fileSize));

  return await sign(s3, putCommand, {
    expiresIn: EXPIRATION_TIME_UPLOAD,
  });
};

// Derive extension from contentType, fallback to original filename's extension
const extFromContentType = (contentType: string, fallbackName?: string) => {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  if (map[contentType]) return map[contentType];
  if (fallbackName?.includes('.')) {
    return fallbackName.split('.').pop() as string;
  }
  return 'bin';
};

const generateFileKey = (userId: string, contentType: string, originalFileName?: string) => {
  const ext = extFromContentType(contentType, originalFileName);
  // Use Bun's global Web Crypto API
  const id = crypto.randomUUID();
  return `users/${userId}/${id}.${ext}`;
};

/**
 * Initialize an upload: returns presigned PUT URL and fileKey.
 * Do not return accessUrl here; generate it on read.
 */
export const getPreSignedUpload = async (
  userId: string,
  contentType: string,
  originalFileName?: string,
  fileSize?: number
) => {
  if (!contentType) {
    throw new Error('contentType is required');
  }

  const fileKey = generateFileKey(userId, contentType, originalFileName);
  const uploadUrl = await getUploadUrl(fileKey, contentType, fileSize);

  // Clients can persist bucket/region along with fileKey if needed
  return { uploadUrl, fileKey, bucket: BUCKET_NAME, region: REGION };
};

/**
 * Generate a short-lived access URL for an existing fileKey.
 */
export const getPreSignedAccess = async (fileKey: string) => {
  const accessUrl = await getAccessUrl(fileKey);
  return { accessUrl, fileKey, bucket: BUCKET_NAME, region: REGION };
};

/**
 * Generate an access URL only for a file key owned by the given user.
 * The optional presign function is an injection seam for callers and tests.
 */
export const getAccessUrlForUser = async (
  userId: string,
  fileKey: string,
  presign: typeof getPreSignedAccess = getPreSignedAccess
) => {
  assertOwnedFileKey(userId, fileKey);
  return presign(fileKey);
};
