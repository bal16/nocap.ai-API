import { Elysia } from 'elysia';

import { isAppError, toErrorResponse } from '../shared/errors';
import { logger } from './logger';

export const errorHandlerPlugin = new Elysia({ name: 'error-handler' }).onError(
  { as: 'global' },
  ({ code, error, set }) => {
    // Elysia maps thrown errors carrying a 404 status to the NOT_FOUND code;
    // domain AppErrors must keep their own message and code.
    if (isAppError(error)) {
      const errorResponse = toErrorResponse(error);
      set.status = errorResponse.status;
      return errorResponse;
    }

    switch (code) {
      case 'VALIDATION':
        set.status = 422;
        return { status: 422, message: 'Validation failed', code: 'VALIDATION_FAILED' };
      case 'PARSE':
        set.status = 400;
        return { status: 400, message: 'Malformed request', code: 'VALIDATION_FAILED' };
      case 'NOT_FOUND':
        set.status = 404;
        return { status: 404, message: 'Not Found', code: 'NOT_FOUND' };
      default: {
        logger.error({ err: error, code }, 'Unhandled error');

        const errorResponse = toErrorResponse(error);
        set.status = errorResponse.status;
        return errorResponse;
      }
    }
  }
);
