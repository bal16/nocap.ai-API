export type HistoryQueryInput = {
  limit?: string;
  cursor?: string;
};

export type HistoryQuery = {
  limit: number;
  cursor?: string;
};

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export function parseHistoryQuery(query: HistoryQueryInput): HistoryQuery {
  const raw = (query.limit ?? '').trim();
  const requested = /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : DEFAULT_LIMIT;

  const limit = requested === 0 ? DEFAULT_LIMIT : Math.min(requested, MAX_LIMIT);
  const cursor = query.cursor?.trim();

  return cursor ? { limit, cursor } : { limit };
}
