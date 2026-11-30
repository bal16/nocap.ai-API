import type { NodeEnv } from './env';

export function buildCookieAttributes(
  nodeEnv: NodeEnv
): { sameSite: 'lax'; secure: false } | { sameSite: 'none'; secure: true } {
  if (nodeEnv === 'production') {
    return { sameSite: 'none', secure: true };
  }

  return { sameSite: 'lax', secure: false };
}
