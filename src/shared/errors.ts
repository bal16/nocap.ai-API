import * as z from 'zod';

export const ErrorResponseSchema = z.object({
  status: z.number(),
  message: z.string(),
  code: z.string(),
  hint: z.string().optional(),
});

export type ErrorCode =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'IMAGE_FETCH_FAILED'
  | 'ANALYSIS_SERVICE_DOWN'
  | 'AI_EMPTY_RESPONSE'
  | 'AI_INVALID_RESPONSE'
  | 'PERSISTENCE_FAILED'
  | 'INTERNAL';

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly hint?: string;

  constructor(status: number, code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export const isAppError = (e: unknown): e is AppError => e instanceof AppError;

export function toErrorResponse(err: unknown): {
  status: number;
  message: string;
  code: ErrorCode;
  hint?: string;
} {
  if (!isAppError(err)) {
    return { status: 500, message: 'Internal Server Error', code: 'INTERNAL' };
  }

  const res: { status: number; message: string; code: ErrorCode; hint?: string } = {
    status: err.status,
    message: err.message,
    code: err.code,
  };
  if (err.hint !== undefined) res.hint = err.hint;
  return res;
}
