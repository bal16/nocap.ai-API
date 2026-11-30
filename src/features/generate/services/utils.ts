import { logger } from '../../../plugins/logger';
import { AppError } from '../../../shared/errors';
import type { GenerateResponse } from '../models/generate.model';
import { AiResponseSchema } from '../models/response.model';

/**
 * Utilities
 */
export const serviceLogger = logger.child({ module: 'content-generator-service' });

export const failImageInaccessible = () =>
  new AppError(
    400,
    'IMAGE_FETCH_FAILED',
    'Image URL not accessible',
    'Ensure the image is publicly accessible or provide a valid signed URL.'
  );

export const failAnalysisUnavailable = () =>
  new AppError(
    502,
    'ANALYSIS_SERVICE_DOWN',
    'Layanan Analisis Desain sedang tidak tersedia. Coba lagi nanti.'
  );

export const failAiEmpty = () =>
  new AppError(502, 'AI_EMPTY_RESPONSE', 'AI returns empty response');

export const cleanFencedJson = (text: string) => text.replace(/```json|```/g, '').trim();

export function parseAiResponse(text: string): Partial<GenerateResponse> {
  let value: unknown;
  try {
    value = JSON.parse(cleanFencedJson(text));
  } catch {
    serviceLogger.error({ textSnippet: text.slice(0, 200) }, 'Failed to parse AI JSON');
    throw new AppError(502, 'AI_INVALID_RESPONSE', 'AI returned an invalid response');
  }

  const result = AiResponseSchema.safeParse(value);
  if (!result.success) {
    serviceLogger.error({ issues: result.error.issues }, 'AI response failed schema validation');
    throw new AppError(502, 'AI_INVALID_RESPONSE', 'AI returned an invalid response');
  }

  return result.data as Partial<GenerateResponse>;
}

export const sliceIfNeeded = <T>(arr: T[] | undefined, max: number) => (arr ?? []).slice(0, max);
