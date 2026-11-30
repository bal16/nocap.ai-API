import * as z from 'zod';
import { GenerateRequestSchema, GenerateResponseSchema } from './models/generate.model';
import { ErrorResponseSchema } from '../../shared/errors';
import {
  HistoryDetailResponseSchema,
  HistoryListResponseSchema,
  HistoryQuerySchema,
} from './models/history.model';

export const analyzeContentSchema = {
  detail: {
    summary: 'Generate from Image',
    description:
      'Generate curation, caption, songs, topics, and engagement analytics from an image.',
    operationId: 'generateFromImage',
    tags: ['AI Generation'],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          example: {
            fileKey: 'users/123/posts/foto-unik.jpg',
            tasks: ['curation', 'caption', 'songs', 'topics', 'engagement'],
            language: 'en',
            context: { userId: 'usr_123', postIntent: 'travel vlog' },
            limits: { maxSongs: 5, maxTopics: 8 },
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Success',
        content: {
          'application/json': {
            example: {
              curation: {
                isAppropriate: true,
                labels: ['outdoor', 'landscape'],
                risk: 'low',
                notes: 'No sensitive content detected.',
              },
              caption: {
                text: 'Sunset hues over the quiet coastline.',
                alternatives: ['Golden hour by the sea.', 'A calm evening embracing the shore.'],
              },
              songs: [
                { title: 'Ocean Eyes', artist: 'Billie Eilish', reason: 'Calm coastal vibe' },
                { title: 'Sunset Lover', artist: 'Petit Biscuit', reason: 'Warm sunset mood' },
              ],
              topics: [
                { topic: 'Travel', confidence: 0.94 },
                { topic: 'Photography', confidence: 0.89 },
                { topic: 'Nature', confidence: 0.87 },
              ],
              engagement: {
                estimatedScore: 0.78,
                drivers: ['color palette', 'subject clarity'],
                suggestions: ['Add a human subject', 'Include location tag'],
              },
              meta: {
                language: 'en',
                generatedAt: '2025-12-03T07:30:16Z',
              },
            },
          },
        },
      },
      400: {
        description: 'Bad Request / Image Error',
        content: {
          'application/json': {
            example: {
              status: 400,
              message: 'Image URL not accessible',
              code: 'IMAGE_FETCH_FAILED',
              hint: 'Ensure the image is publicly accessible or provide a valid signed URL.',
            },
          },
        },
      },
      401: { description: 'Unauthorized' },
      429: {
        description: 'Rate limit exceeded',
        content: {
          'application/json': {
            example: {
              status: 429,
              message: 'Too Many Requests',
              code: 'RATE_LIMITED',
            },
          },
        },
      },
      502: { description: 'Analysis service unavailable' },
    },
  },
  body: GenerateRequestSchema,
  response: {
    200: GenerateResponseSchema,
    400: ErrorResponseSchema,
    401: ErrorResponseSchema,
    429: ErrorResponseSchema,
    500: ErrorResponseSchema,
    502: ErrorResponseSchema,
  },
};

export const getHistorySchema = {
  detail: {
    summary: 'Get Generation History',
    description: 'Fetch generated outputs history for the current session.',
    operationId: 'getGenerationHistory',
    tags: ['AI Generation'],
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'History List',
        content: {
          'application/json': {
            example: {
              items: [
                {
                  id: 'clx000000000000000000000',
                  fileKey: 'users/123/foto-unik.jpg',
                  imageUrl: 'https://my-bucket.s3.aws.com/users/123/foto-unik.jpg?Signature=...',
                  engagement: { estimatedScore: 0.78 },
                  createdAt: '2026-01-01T00:00:00.000Z',
                },
              ],
              pageInfo: { limit: 20, nextCursor: null, hasNextPage: false },
            },
          },
        },
      },
      401: { description: 'Unauthorized' },
    },
  },
  query: HistoryQuerySchema,
  response: {
    200: HistoryListResponseSchema,
    401: ErrorResponseSchema,
    500: ErrorResponseSchema,
  },
};

export const getHistoryDetailSchema = {
  detail: {
    summary: 'Get History Detail',
    description: 'Fetch a single generated item by ID.',
    operationId: 'getGenerationHistoryDetail',
    tags: ['AI Generation'],
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Detail Item',
        content: {
          'application/json': {
            example: {
              item: {
                id: 'clx000000000000000000000',
                fileKey: 'users/123/foto-unik.jpg',
                imageUrl: 'https://my-bucket.s3.aws.com/users/123/foto-unik.jpg?Signature=...',
                curation: { isAppropriate: true, risk: 'low', notes: '', labels: [] },
                caption: { text: 'Sunset hues over the quiet coastline.', alternatives: [] },
                songs: [],
                topics: [],
                engagement: {
                  estimatedScore: 0.78,
                  estimatedLikes: 10,
                  drivers: [],
                  suggestions: [],
                },
                meta: { language: 'id', generatedAt: '2026-01-01T00:00:00.000Z' },
              },
            },
          },
        },
      },
      403: { description: 'Forbidden' },
      404: { description: 'Not Found' },
      401: { description: 'Unauthorized' },
    },
  },
  params: z.object({
    id: z.cuid(),
  }),
  response: {
    200: HistoryDetailResponseSchema,
    403: ErrorResponseSchema,
    404: ErrorResponseSchema,
    401: ErrorResponseSchema,
  },
};
