import { describe, expect, test } from 'bun:test';
import { AppError, isAppError } from './errors';
import { assertOwnedFileKey, isOwnedFileKey, mimeTypeFromFileKey } from './file-key';

describe('isOwnedFileKey', () => {
  test('accepts a key under the owning user', () => {
    expect(isOwnedFileKey('123', 'users/123/x.jpg')).toBe(true);
  });

  test('rejects keys of another user and absolute-looking keys', () => {
    expect(isOwnedFileKey('123', 'users/124/x.jpg')).toBe(false);
    expect(isOwnedFileKey('123', '/users/123/x.jpg')).toBe(false);
  });

  test('compares the user id as an exact segment', () => {
    expect(isOwnedFileKey('123', 'users/1234/x.jpg')).toBe(false);
  });

  test('requires a single non-empty filename segment', () => {
    expect(isOwnedFileKey('123', 'users/123/')).toBe(false);
    expect(isOwnedFileKey('123', 'users/123//x.jpg')).toBe(false);
    expect(isOwnedFileKey('123', 'users/123/posts/x.jpg')).toBe(false);
  });

  test('rejects dot segments as the filename', () => {
    expect(isOwnedFileKey('123', 'users/123/..')).toBe(false);
    expect(isOwnedFileKey('123', 'users/123/.')).toBe(false);
    expect(isOwnedFileKey('123', 'users/123/../456/x.jpg')).toBe(false);
  });

  test('rejects backslashes in the filename', () => {
    expect(isOwnedFileKey('123', 'users/123/a\\b.jpg')).toBe(false);
  });
});

describe('assertOwnedFileKey', () => {
  test('does not throw for an owned key', () => {
    expect(() => assertOwnedFileKey('123', 'users/123/x.jpg')).not.toThrow();
  });

  test('throws a 403 AppError for a foreign key', () => {
    let caught: unknown;

    try {
      assertOwnedFileKey('123', 'users/1234/x.jpg');
    } catch (err) {
      caught = err;
    }

    expect(isAppError(caught)).toBe(true);
    expect(caught).toBeInstanceOf(AppError);
    const appError = caught as AppError;
    expect(appError.status).toBe(403);
    expect(appError.code).toBe('FORBIDDEN');
    expect(appError.message).toBe('You do not have access to this file');
  });
});

describe('mimeTypeFromFileKey', () => {
  test('maps jpg and falls back to octet-stream', () => {
    expect(mimeTypeFromFileKey('users/123/x.jpg')).toBe('image/jpeg');
    expect(mimeTypeFromFileKey('users/123/x.bin')).toBe('application/octet-stream');
    expect(mimeTypeFromFileKey('users/123/x')).toBe('application/octet-stream');
  });

  test('maps png', () => {
    expect(mimeTypeFromFileKey('users/123/x.png')).toBe('image/png');
  });

  test('maps webp', () => {
    expect(mimeTypeFromFileKey('users/123/x.webp')).toBe('image/webp');
  });

  test('maps gif', () => {
    expect(mimeTypeFromFileKey('users/123/x.gif')).toBe('image/gif');
  });

  test('maps jpeg', () => {
    expect(mimeTypeFromFileKey('users/123/x.jpeg')).toBe('image/jpeg');
  });

  test('is case-insensitive about the extension', () => {
    expect(mimeTypeFromFileKey('users/123/X.JPG')).toBe('image/jpeg');
    expect(mimeTypeFromFileKey('users/123/X.JPEG')).toBe('image/jpeg');
    expect(mimeTypeFromFileKey('users/123/X.PNG')).toBe('image/png');
    expect(mimeTypeFromFileKey('users/123/X.WeBp')).toBe('image/webp');
    expect(mimeTypeFromFileKey('users/123/X.GIF')).toBe('image/gif');
  });
});
