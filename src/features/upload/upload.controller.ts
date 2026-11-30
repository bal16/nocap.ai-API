import { Elysia } from 'elysia';

import {
  DEFAULT_MAX_SIZE,
  EXPIRATION_TIME_ACCESS,
  EXPIRATION_TIME_UPLOAD,
} from '../../config/s3';

import { loggerPlugins } from '../../plugins/logger';
import { betterAuthPlugin } from '../../plugins/better-auth';
import { openApiPlugins } from '../../plugins/open-api';

import { toErrorResponse } from '../../shared/errors';
import { assertOwnedFileKey } from '../../shared/file-key';

import { getPreSignedUpload, getPreSignedAccess } from './upload.service';
import { generatePresignUrlSchema, generateAccessUrlSchema } from './upload.docs';

type UploadControllerDeps = {
  getPreSignedUpload?: typeof getPreSignedUpload;
  getPreSignedAccess?: typeof getPreSignedAccess;
  authPlugin?: Elysia;
};

export const createUploadController = ({
  getPreSignedUpload: presignUpload = getPreSignedUpload,
  getPreSignedAccess: presignAccess = getPreSignedAccess,
  authPlugin = betterAuthPlugin as unknown as Elysia,
}: UploadControllerDeps = {}) =>
  new Elysia({ name: 'Upload Controller', prefix: '/image' })
    .use(loggerPlugins)
    .use(authPlugin as unknown as typeof betterAuthPlugin)
    .use(openApiPlugins)
    // Init upload: returns uploadUrl + fileKey
    .post(
      '/get-presign-url',
      async ({ body, user }) => {
        const { fileName, contentType, fileSize } = body;

        const { uploadUrl, fileKey, bucket, region } = await presignUpload(
          user.id,
          contentType,
          fileName,
          fileSize
        );

        return {
          uploadUrl,
          fileKey,
          bucket,
          region,
          expiresIn: EXPIRATION_TIME_UPLOAD,
          maxSize: DEFAULT_MAX_SIZE,
        };
      },
      {
        auth: true,
        ...generatePresignUrlSchema,
      }
    )
    // Read: returns short-lived access URL for a given fileKey
    .post(
      '/get-access-url',
      async ({ body, user, set }) => {
        try {
          assertOwnedFileKey(user.id, body.fileKey);
        } catch (err) {
          const errorResponse = toErrorResponse(err);
          set.status = errorResponse.status;
          return errorResponse;
        }

        const { accessUrl, bucket, region } = await presignAccess(body.fileKey);
        return {
          accessUrl,
          fileKey: body.fileKey,
          bucket,
          region,
          expiresIn: EXPIRATION_TIME_ACCESS,
        };
      },
      {
        auth: true,
        ...generateAccessUrlSchema,
      }
    );

export const uploadController = createUploadController();
