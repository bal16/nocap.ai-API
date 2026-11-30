import { describe, expect, test } from 'bun:test';

const { parseHistoryQuery } = await import('./history.query');

describe('parseHistoryQuery', () => {
  test('defaults to 20 items without a cursor', () => {
    expect(parseHistoryQuery({})).toEqual({ limit: 20 });
  });

  test('accepts a valid limit', () => {
    expect(parseHistoryQuery({ limit: '5' })).toEqual({ limit: 5 });
  });

  test('falls back to 20 for zero, negative and non-numeric limits', () => {
    expect(parseHistoryQuery({ limit: '0' }).limit).toBe(20);
    expect(parseHistoryQuery({ limit: '-3' }).limit).toBe(20);
    expect(parseHistoryQuery({ limit: 'abc' }).limit).toBe(20);
    expect(parseHistoryQuery({ limit: '' }).limit).toBe(20);
  });

  test('caps a very large limit at 50', () => {
    expect(parseHistoryQuery({ limit: '1000' }).limit).toBe(50);
  });

  test('passes a non-empty cursor and drops whitespace', () => {
    expect(parseHistoryQuery({ cursor: 'clx123' })).toEqual({ limit: 20, cursor: 'clx123' });
    expect(parseHistoryQuery({ cursor: '  ' })).toEqual({ limit: 20 });
  });
});
