import { EXPIRATION_TIME_ACCESS } from '../../config/s3';
import { ErrorResponseSchema } from '../../shared/errors';

import {
  UploadRequestSchema,
  UploadResponseSchema,
  AccessUrlRequestSchema,
  AccessUrlResponseSchema,
} from './upload.model';

export const generatePresignUrlSchema = {
  detail: {
    summary: 'Generate pre-signed upload URL',
    description:
      'Returns a pre-signed URL to upload an image along with fileKey. Access URLs are generated separately on read. The 5MB limit is enforced when fileSize is supplied.',
    operationId: 'generateImagePresignUrl',
    tags: ['Upload'],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          example: {
            fileName: 'foto-unik.jpg',
            contentType: 'image/jpeg',
            fileSize: 524288,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Pre-signed URL generated',
        content: {
          'application/json': {
            example: {
              uploadUrl:
                'https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...',
              fileKey: 'users/123/550e8400-e29b-41d4-a716-446655440000.jpg',
              bucket: 'my-bucket',
              region: 'us-east-1',
              expiresIn: 300,
              maxSize: 5_242_880,
            },
          },
        },
      },
      401: { description: 'Unauthorized' },
    },
  },
  body: UploadRequestSchema,
  response: {
    200: UploadResponseSchema,
    401: ErrorResponseSchema,
  },
};

export const generateAccessUrlSchema = {
  detail: {
    summary: 'Generate pre-signed access URL',
    description: 'Returns a short-lived pre-signed URL to read an object by fileKey.',
    operationId: 'generateImageAccessUrl',
    tags: ['Upload'],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          example: {
            fileKey: 'users/123/550e8400-e29b-41d4-a716-446655440000.jpg',
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Access URL generated',
        content: {
          'application/json': {
            example: {
              accessUrl:
                'https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...',
              fileKey: 'users/123/550e8400-e29b-41d4-a716-446655440000.jpg',
              bucket: 'my-bucket',
              region: 'us-east-1',
              expiresIn: EXPIRATION_TIME_ACCESS,
            },
          },
        },
      },
      401: { description: 'Unauthorized' },
    },
  },
  body: AccessUrlRequestSchema,
  response: {
    200: AccessUrlResponseSchema,
    401: ErrorResponseSchema,
  },
};
