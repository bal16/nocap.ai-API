import { describe, expect, test } from 'bun:test';
import { AppError, isAppError, toErrorResponse } from './errors';

describe('AppError', () => {
  test('exposes status, code, message and name', () => {
    const err = new AppError(403, 'FORBIDDEN', 'You do not have access to this file');

    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AppError');
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
    expect(err.message).toBe('You do not have access to this file');
    expect(err.hint).toBeUndefined();
  });

  test('keeps an optional hint', () => {
    const err = new AppError(404, 'NOT_FOUND', 'Image not found', 'Upload the image first');

    expect(err.hint).toBe('Upload the image first');
  });
});

describe('isAppError', () => {
  test('narrows AppError instances only', () => {
    const appError: unknown = new AppError(400, 'VALIDATION_FAILED', 'bad input');

    expect(isAppError(appError)).toBe(true);
    expect(isAppError(new Error('plain'))).toBe(false);
    expect(isAppError({ status: 400, code: 'VALIDATION_FAILED' })).toBe(false);
    expect(isAppError(null)).toBe(false);
    expect(isAppError('AppError')).toBe(false);
  });
});

describe('toErrorResponse', () => {
  test('passes AppError fields through without a hint key', () => {
    const err = new AppError(404, 'NOT_FOUND', 'Image not found');
    const res = toErrorResponse(err);

    expect(res).toEqual({ status: 404, message: 'Image not found', code: 'NOT_FOUND' });
    expect('hint' in res).toBe(false);
  });

  test('includes hint when the AppError has one', () => {
    const err = new AppError(500, 'ANALYSIS_SERVICE_DOWN', 'Analysis unavailable', 'Retry shortly');
    const res = toErrorResponse(err);

    expect(res).toEqual({
      status: 500,
      message: 'Analysis unavailable',
      code: 'ANALYSIS_SERVICE_DOWN',
      hint: 'Retry shortly',
    });
  });

  test('hides the message of a plain Error', () => {
    const res = toErrorResponse(new Error('pq: password authentication failed'));

    expect(res).toEqual({
      status: 500,
      message: 'Internal Server Error',
      code: 'INTERNAL',
    });
  });

  test.each([['boom'], [{ status: 400, message: 'leak me' }], [null], [undefined]])(
    'maps non-Error value %p to a generic 500',
    (thrown) => {
      expect(toErrorResponse(thrown)).toEqual({
        status: 500,
        message: 'Internal Server Error',
        code: 'INTERNAL',
      });
    }
  );
});
