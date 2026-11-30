import * as z from 'zod';

import { DEFAULT_MAX_SIZE } from '../../config/s3';

export const UploadRequestSchema = z.object({
  fileName: z
    .string()
    .min(1, 'fileName is required')
    .refine((s) => /\.[A-Za-z0-9]+$/.test(s), 'fileName must include an extension'),
  contentType: z
    .string()
    .min(1, 'contentType is required')
    .refine((ct) => /^image\/(png|jpeg|jpg|webp|gif)$/.test(ct), 'Unsupported content type'),
  fileSize: z.number().int().min(1).max(DEFAULT_MAX_SIZE).optional(),
});

export const UploadResponseSchema = z.object({
  uploadUrl: z.url(),
  fileKey: z.string(),
  bucket: z.string(),
  region: z.string(),
  expiresIn: z.number(),
  maxSize: z.number(),
});

export const AccessUrlRequestSchema = z.object({
  fileKey: z.string().min(1, 'fileKey is required'),
});

export const AccessUrlResponseSchema = z.object({
  accessUrl: z.url(),
  fileKey: z.string(),
  bucket: z.string(),
  region: z.string(),
  expiresIn: z.number(),
});
