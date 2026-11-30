import { AppError } from './errors';

export function isOwnedFileKey(userId: string, fileKey: string): boolean {
  const prefix = `users/${userId}/`;
  if (!fileKey.startsWith(prefix)) return false;

  const filename = fileKey.slice(prefix.length);
  if (filename.length === 0 || filename.includes('/')) return false;
  if (filename.includes('\\')) return false;
  if (filename === '.' || filename === '..') return false;
  return true;
}

export function assertOwnedFileKey(userId: string, fileKey: string): void {
  if (!isOwnedFileKey(userId, fileKey)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this file');
  }
}

export function mimeTypeFromFileKey(fileKey: string): string {
  const dot = fileKey.lastIndexOf('.');
  const ext = dot === -1 ? '' : fileKey.slice(dot + 1).toLowerCase();

  switch (ext) {
    case 'jpg':
      return 'image/jpeg';
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}
