# NoCap.AI API — Bruno collection

Open this directory as a Bruno collection.

## Variables

Set in `collection.bru` (or override with a Bruno environment):

| Variable | Meaning |
|---|---|
| `BASE_URL` | API base URL (default: production) |
| `ACCESS_TOKEN` | Bearer token from **Auth / Sign In Email** (`token` in the response) |
| `FILE_KEY` | Object key returned by **Image / Get Presign Upload URL** |
| `HISTORY_ID` | `id` from **Generate / History List** |
| `NEXT_CURSOR` | `pageInfo.nextCursor` from **Generate / History List** |

## Flow

1. `Auth / Sign Out` or `Health` to check the deployment.
2. `Auth / Sign In Email` (or Google) → copy `token` into `ACCESS_TOKEN`.
3. `Image / Get Presign Upload URL` → copy `fileKey` into `FILE_KEY`, then PUT the file to `uploadUrl`.
4. `Generate / From Image` → uses `FILE_KEY`.
5. `Generate / History List` → copy an `id` into `HISTORY_ID` and `pageInfo.nextCursor` into `NEXT_CURSOR`.

## Notes

- Better Auth routes are mounted under `/api/auth/*` (the contract document still shows `/auth/*`).
- `GET /generate/history` clamps `limit` to 1–50 (default 20).
- `POST /generate/from-image` is rate limited to 5 requests/minute per token/IP; the 6th returns `429`.
- `GET /api/auth/get-session` with no/invalid token returns `200 null`; protected feature routes return `401 {status, message, code:'AUTH_REQUIRED'}`.
