# API CONTRACT

## Info

- App Name: NoCap.AI – Marketing Sosmed App
- Version: 1.0.0
- Description: Backend API for social media marketing workflows: auth, image uploads, AI-assisted content generation, and engagement analytics.
- Authentication:
  - Scheme: Bearer session token (`Authorization: Bearer <session token>`)
  - The token is an opaque Better Auth **session token**, returned by sign-up/sign-in.
  - Providers: Email/Password and Google OAuth.
  - Better Auth routes are mounted at `/api/auth`, and all feature routes below require the bearer token unless stated otherwise.
- Tags (Feature Groups):
  - Better Auth
  - Upload
  - AI Generation
  - Health
- API docs: `GET /docs` (OpenAPI UI) and `GET /docs/json` (OpenAPI schema).
- Rate limiting: only `POST /generate/from-image` is limited, to 5 requests per 60 seconds.

### Error format

Feature routes (everything except the Better Auth routes) return one error shape:

```json
{
  "status": 403,
  "message": "You do not have access to this file",
  "code": "FORBIDDEN"
}
```

| Field     | Type   | Notes                                     |
| --------- | ------ | ----------------------------------------- |
| `status`  | number | Mirrors the HTTP status code.             |
| `message` | string | Human-readable message.                   |
| `code`    | string | Stable machine-readable code (see below). |
| `hint`    | string | Optional; present only when helpful.      |

| Code                    | Typical status | Meaning                                      |
| ----------------------- | -------------- | -------------------------------------------- |
| `AUTH_REQUIRED`         | 401            | Missing or invalid session.                  |
| `FORBIDDEN`             | 403            | Resource is not owned by the caller.         |
| `NOT_FOUND`             | 404            | Resource does not exist for this user.       |
| `VALIDATION_FAILED`     | 422            | Request body/query/params failed validation. |
| `IMAGE_FETCH_FAILED`    | 400            | The stored image could not be downloaded.    |
| `ANALYSIS_SERVICE_DOWN` | 502            | Upstream analysis service is unavailable.    |
| `AI_EMPTY_RESPONSE`     | 502            | The AI returned no content.                  |
| `AI_INVALID_RESPONSE`   | 502            | The AI returned unparseable/invalid JSON.    |
| `PERSISTENCE_FAILED`    | 500            | Generation history could not be saved.       |
| `INTERNAL`              | 500            | Unexpected server error (message is hidden). |
| `RATE_LIMITED`          | 429            | Rate limiter rejected the request.           |

Malformed JSON bodies are rejected with HTTP 400 and `{"status":400,"message":"Malformed request","code":"VALIDATION_FAILED"}`. Validation failures always return HTTP 422 with `{"status":422,"message":"Validation failed","code":"VALIDATION_FAILED"}`.

Better Auth routes (`/api/auth/*`) use Better Auth's own error shape instead: `{"message": string, "code": string}`.

## Feature

### Health & Docs

#### Root

Liveness check used by infrastructure.

**GET** `/`

**Response (Success)**: plain text, `NoCap.AI API is running!`

#### Health

**GET** `/health`

**Response (Success)**:

```json
{
  "message": "ok"
}
```

#### API Documentation

Serves the generated OpenAPI document and its UI.

- **GET** `/docs` – interactive OpenAPI UI (HTML).
- **GET** `/docs/json` – OpenAPI schema as JSON.

### Better Auth

All routes in this section are handled by Better Auth under `/api/auth`. They accept either the bearer session token or the session cookie.

Sign-in and sign-up responses that create a session also expose the token in the `set-auth-token` response header.

#### Sign Up

Create a user with email and password.

**POST** `/api/auth/sign-up/email`

**Headers**:

- `Content-Type: application/json`

**Request**:

```json
{
  "email": "new.user@example.com",
  "password": "StrongP@ssw0rd!",
  "name": "New User",
  "image": "https://cdn.example.com/avatars/new-user.png",
  "callbackURL": "https://app.example.com/verify-email",
  "rememberMe": true
}
```

| Field         | Type    | Required | Notes                            |
| ------------- | ------- | -------- | -------------------------------- |
| `email`       | string  | yes      | Must be a valid email address.   |
| `password`    | string  | yes      | Non-empty.                       |
| `name`        | string  | yes      | Display name.                    |
| `image`       | string  | no       | Profile image URL.               |
| `callbackURL` | string  | no       | Email-verification callback URL. |
| `rememberMe`  | boolean | no       | Defaults to `true`.              |

**Response (Success)** `200`:

```json
{
  "token": "SESSION_TOKEN",
  "user": {
    "id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "email": "new.user@example.com",
    "name": "New User",
    "image": "https://cdn.example.com/avatars/new-user.png",
    "emailVerified": false,
    "createdAt": "2025-12-03T07:21:16.471Z",
    "updatedAt": "2025-12-03T07:21:16.471Z"
  }
}
```

**Response (Error)** `422`:

```json
{
  "message": "User already exists. Use another email.",
  "code": "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
}
```

**Notes**:

- `token` is the session token used as the bearer token. It is `null` only when auto sign-in is disabled.
- Invalid or missing fields return `400` with `{"message": "...", "code": "VALIDATION_ERROR"}`.

#### Sign In

Sign in with email and password.

**POST** `/api/auth/sign-in/email`

**Headers**:

- `Content-Type: application/json`

**Request**:

```json
{
  "email": "user@example.com",
  "password": "StrongP@ssw0rd!",
  "callbackURL": "/verify",
  "rememberMe": true
}
```

**Response (Success)** `200`:

```json
{
  "redirect": true,
  "token": "SESSION_TOKEN",
  "url": "/verify",
  "user": {
    "id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "name": "Jane Doe",
    "email": "user@example.com",
    "emailVerified": false,
    "image": "https://cdn.example.com/avatars/jane.png",
    "createdAt": "2025-12-03T07:21:16.471Z",
    "updatedAt": "2025-12-03T07:21:16.471Z"
  }
}
```

**Response (Error)** `401`:

```json
{
  "message": "Invalid email or password",
  "code": "INVALID_EMAIL_OR_PASSWORD"
}
```

**Notes**:

- Without `callbackURL`, `redirect` is `false` and `url` is `null`; the response shape is otherwise the same.
- `token` is the session token returned by Better Auth.

#### Google Sign In

Start a social (Google) sign-in flow.

**POST** `/api/auth/sign-in/social`

**Headers**:

- `Content-Type: application/json`

**Request**:

```json
{
  "provider": "google",
  "callbackURL": "/dashboard",
  "newUserCallbackURL": "/welcome",
  "errorCallbackURL": "/error",
  "disableRedirect": true,
  "scopes": ["email", "profile"],
  "loginHint": "user@example.com",
  "requestSignUp": false
}
```

**Response (Success)** `200`:

```json
{
  "url": "https://accounts.google.com/o/oauth2/v2/auth?client_id=...&state=...",
  "redirect": false
}
```

**Notes**:

- The success body contains **only** `url` and `redirect`.
- With `disableRedirect: true`, `redirect` is `false` and the client must navigate to `url` itself.
- Without `disableRedirect`, `redirect` is `true` and the same `url` is also sent in the `Location` response header.
- If `idToken` is supplied (mobile flow; Google supports it), Better Auth skips the redirect and returns a session instead: `{"redirect": false, "token": "SESSION_TOKEN", "user": {...}}`.
- Provider/configuration errors use Better Auth's error shape with a 4xx status.

#### Sign Out

Sign out the current session.

**POST** `/api/auth/sign-out`

**Headers**:

- Optional: `Authorization: Bearer <session token>`

**Request**: empty body (or `{}`).

**Response (Success)** `200`:

```json
{
  "success": true
}
```

**Notes**:

- The endpoint is idempotent: it returns success even when no session is present.
- Works with either the bearer token or the session cookie; the session is deleted and the cookie is cleared.
- `url`/`redirect` appear only for providers that support RP-initiated logout.

#### Get Session

Return the current session and user.

**GET** `/api/auth/get-session`

**Headers**:

- Optional: `Authorization: Bearer <session token>`

**Response (Success)** `200`:

```json
{
  "session": {
    "id": "SESSION_ID",
    "token": "SESSION_TOKEN",
    "userId": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "createdAt": "2025-12-03T07:21:16.000Z",
    "updatedAt": "2025-12-03T07:21:16.000Z",
    "expiresAt": "2025-12-10T07:21:16.000Z",
    "ipAddress": "203.0.113.42",
    "userAgent": "Mozilla/5.0 ..."
  },
  "user": {
    "id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "email": "user@example.com",
    "name": "Jane Doe",
    "image": "https://cdn.example.com/avatars/jane.png",
    "emailVerified": false,
    "createdAt": "2025-12-03T07:21:16.000Z",
    "updatedAt": "2025-12-03T07:21:16.000Z"
  }
}
```

**Response (No session)** `200`:

```json
null
```

**Notes**:

- Missing or invalid credentials are **not** an error here: the status is `200` and the body is `null`.
- `POST /api/auth/get-session` is also accepted.

### Upload

All upload routes require a valid bearer session token.

#### Get Presign URL Image

Get a pre-signed URL to upload an image directly to object storage. The URL is time-limited and scoped to the provided content type (and size, when supplied).

**POST** `/image/get-presign-url`

**Headers**:

- `Authorization: Bearer <session token>`
- `Content-Type: application/json`

**Request**:

```json
{
  "fileName": "foto-unik.jpg",
  "contentType": "image/jpeg",
  "fileSize": 524288
}
```

| Field         | Type   | Required | Notes                                                                     |
| ------------- | ------ | -------- | ------------------------------------------------------------------------- |
| `fileName`    | string | yes      | Must include an extension, e.g. `foto-unik.jpg`.                          |
| `contentType` | string | yes      | One of `image/png`, `image/jpeg`, `image/jpg`, `image/webp`, `image/gif`. |
| `fileSize`    | number | no       | Integer, 1–5242880. Signed as `Content-Length` when provided.             |

**Response (Success)** `200`:

```json
{
  "uploadUrl": "https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...",
  "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg",
  "bucket": "my-bucket",
  "region": "us-east-1",
  "expiresIn": 300,
  "maxSize": 5242880
}
```

**Response (Error)** `422`:

```json
{
  "status": 422,
  "message": "Validation failed",
  "code": "VALIDATION_FAILED"
}
```

**Notes**:

- `expiresIn` is 300 seconds (5 minutes).
- `maxSize` is 5242880 bytes (5 MB). The limit is only enforced on the signed request when `fileSize` is supplied.
- The server generates `fileKey` as `users/<userId>/<uuid>.<ext>`. For `image/jpeg`, `image/png`, `image/webp`, and `image/gif` the extension comes from `contentType`; `image/jpg` is not in that map, so it falls back to the extension of `fileName`.
- PUT to `uploadUrl` with the same `Content-Type` (and, when `fileSize` was sent, the same body size), since those values are part of the signature.
- 401 (`AUTH_REQUIRED`) is returned when the bearer token is missing or invalid.

#### Get Access URL Image

Generate a time-limited URL to read an uploaded image by its `fileKey`.

**POST** `/image/get-access-url`

**Headers**:

- `Authorization: Bearer <session token>`
- `Content-Type: application/json`

**Request**:

```json
{
  "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg"
}
```

**Response (Success)** `200`:

```json
{
  "accessUrl": "https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...",
  "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg",
  "bucket": "my-bucket",
  "region": "us-east-1",
  "expiresIn": 3600
}
```

**Response (Error)** `403`:

```json
{
  "status": 403,
  "message": "You do not have access to this file",
  "code": "FORBIDDEN"
}
```

**Notes**:

- `expiresIn` is 3600 seconds (1 hour).
- Ownership rule: `fileKey` must be exactly `users/<your userId>/<file>` — a single file name with no nested path, no `\`, and not `.` or `..`. Anything else is rejected with 403, including keys belonging to another user.
- 401 (`AUTH_REQUIRED`) is returned when the bearer token is missing or invalid; invalid bodies return 422 (`VALIDATION_FAILED`).

### AI Generation

All generation routes require a valid bearer session token.

#### Generate from Image

Generate curation, caption, songs, topics, and engagement analytics from an uploaded image.

**POST** `/generate/from-image`

**Headers**:

- `Authorization: Bearer <session token>`
- `Content-Type: application/json`

**Request**:

```json
{
  "follower": 10,
  "hour": 10,
  "day": 10,
  "caption_len": 10,
  "hastag_count": 10,
  "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg",
  "imageUrl": "https://cdn.example.com/backup/foto-unik.jpg",
  "tasks": ["curation", "caption", "songs", "topics", "engagement"],
  "language": "en",
  "context": { "userId": "usr_123", "postIntent": "travel vlog" },
  "limits": { "maxSongs": 5, "maxTopics": 8 }
}
```

| Field          | Type     | Required | Default                                                | Notes                                                         |
| -------------- | -------- | -------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| `follower`     | number   | yes      | –                                                      | Follower count used for engagement prediction.                |
| `hour`         | number   | yes      | –                                                      | Hour of the day.                                              |
| `day`          | number   | yes      | –                                                      | Day of the week.                                              |
| `caption_len`  | number   | yes      | –                                                      | Caption length.                                               |
| `hastag_count` | number   | yes      | –                                                      | Hashtag count (field name is intentionally spelled this way). |
| `fileKey`      | string   | yes      | –                                                      | Key returned by the upload presign endpoint.                  |
| `imageUrl`     | string   | no       | –                                                      | Accepted for backwards compatibility and ignored.             |
| `tasks`        | string[] | no       | `["curation","caption","songs","topics","engagement"]` | Tasks for the AI.                                             |
| `language`     | string   | no       | `"id"`                                                 | Output language.                                              |
| `context`      | object   | no       | –                                                      | `{ userId?, postIntent? }`.                                   |
| `limits`       | object   | no       | `{ maxSongs: 5, maxTopics: 8 }`                        | Caps applied to the result arrays.                            |

**Response (Success)** `200`:

```json
{
  "imageUrl": "https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...",
  "curation": {
    "isAppropriate": true,
    "risk": "low",
    "notes": "No sensitive content detected.",
    "labels": ["outdoor", "landscape"]
  },
  "caption": {
    "text": "Sunset hues over the quiet coastline.",
    "alternatives": ["Golden hour by the sea.", "A calm evening embracing the shore."]
  },
  "songs": [
    { "title": "Ocean Eyes", "artist": "Billie Eilish", "reason": "Calm coastal vibe" },
    { "title": "Sunset Lover", "artist": "Petit Biscuit", "reason": "Warm sunset mood" }
  ],
  "topics": [
    { "topic": "Travel", "confidence": 0.94 },
    { "topic": "Photography", "confidence": 0.89 },
    { "topic": "Nature", "confidence": 0.87 }
  ],
  "engagement": {
    "estimatedLikes": 10,
    "estimatedScore": 0.78,
    "drivers": ["color palette", "subject clarity"],
    "suggestions": ["Add a human subject", "Include location tag"]
  },
  "meta": {
    "language": "en",
    "generatedAt": "2025-12-03T07:30:16.000Z"
  }
}
```

**Response (Error)** `400`:

```json
{
  "status": 400,
  "message": "Image URL not accessible",
  "code": "IMAGE_FETCH_FAILED",
  "hint": "Ensure the image is publicly accessible or provide a valid signed URL."
}
```

| Status | Code                                                                  | When                                           |
| ------ | --------------------------------------------------------------------- | ---------------------------------------------- |
| 401    | `AUTH_REQUIRED`                                                       | Missing/invalid bearer token.                  |
| 403    | `FORBIDDEN`                                                           | `fileKey` is not owned by the caller.          |
| 422    | `VALIDATION_FAILED`                                                   | Body failed schema validation.                 |
| 429    | `RATE_LIMITED`                                                        | More than 5 requests in 60 seconds.            |
| 500    | `PERSISTENCE_FAILED` / `INTERNAL`                                     | History could not be saved / unexpected error. |
| 502    | `ANALYSIS_SERVICE_DOWN` / `AI_EMPTY_RESPONSE` / `AI_INVALID_RESPONSE` | Upstream AI failure.                           |

**Notes**:

- The server derives a fresh presigned URL from `fileKey` and verifies ownership; the request `imageUrl` value is never used. If supplied it must still pass URL validation (`422` otherwise).
- `songs[].reason` and `topics[].confidence` are optional in the response schema.
- Rate limit: 5 requests per 60 seconds per credential. Requests are keyed by `token:<authorization header>` when the header is present, otherwise `ip:<client ip>`.
- Rate-limit response headers are enabled: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, plus `Retry-After` on 429.
- 429 body:

```json
{
  "status": 429,
  "message": "Too Many Requests",
  "code": "RATE_LIMITED"
}
```

#### Get Generation History

List generation results for the authenticated user, newest first.

**GET** `/generate/history`

**Headers**:

- `Authorization: Bearer <session token>`

**Query Params**:

| Param    | Type   | Required | Notes                                                                |
| -------- | ------ | -------- | -------------------------------------------------------------------- |
| `limit`  | string | no       | Default 20, maximum 50. `0` or a non-numeric value falls back to 20. |
| `cursor` | string | no       | `nextCursor` from the previous page (a history item id).             |

**Response (Success)** `200`:

```json
{
  "items": [
    {
      "id": "clx000000000000000000000",
      "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg",
      "imageUrl": "https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...",
      "engagement": {
        "estimatedScore": 0.78
      },
      "createdAt": "2025-12-03T07:35:16.000Z"
    }
  ],
  "pageInfo": {
    "limit": 20,
    "nextCursor": null,
    "hasNextPage": false
  }
}
```

**Response (Error)** `401`:

```json
{
  "status": 401,
  "message": "Unauthorized",
  "code": "AUTH_REQUIRED"
}
```

**Notes**:

- `limit` is received as a string; the response `pageInfo.limit` is the resolved number.
- Every item includes `imageUrl`, a freshly presigned read URL (valid for 1 hour).
- `engagement` is `null` when the item has no engagement record; when present it contains only `estimatedScore` in this list view.
- `nextCursor` is `null` on the last page. There is no total count.
- Unexpected failures return 500 (`INTERNAL`).

#### Get Generation History Detail

Fetch a single generation result by id.

**GET** `/generate/history/:id`

**Headers**:

- `Authorization: Bearer <session token>`

**Path Params**:

| Param | Type   | Notes                                            |
| ----- | ------ | ------------------------------------------------ |
| `id`  | string | Must be a cuid, e.g. `clx000000000000000000000`. |

**Response (Success)** `200`:

```json
{
  "item": {
    "id": "clx000000000000000000000",
    "fileKey": "users/123/550e8400-e29b-41d4-a716-446655440000.jpg",
    "imageUrl": "https://my-bucket.s3.aws.com/users/123/550e8400-e29b-41d4-a716-446655440000.jpg?Signature=...",
    "curation": {
      "isAppropriate": true,
      "risk": "low",
      "notes": "No sensitive content detected.",
      "labels": ["outdoor", "landscape"]
    },
    "caption": {
      "text": "Sunset hues over the quiet coastline.",
      "alternatives": ["Golden hour by the sea.", "A calm evening embracing the shore."]
    },
    "songs": [{ "title": "Ocean Eyes", "artist": "Billie Eilish", "reason": "Calm coastal vibe" }],
    "topics": [
      { "topic": "Travel", "confidence": 0.94 },
      { "topic": "Photography", "confidence": 0.89 }
    ],
    "engagement": {
      "estimatedLikes": 10,
      "estimatedScore": 0.78,
      "drivers": ["color palette", "subject clarity"],
      "suggestions": ["Add a human subject", "Include location tag"]
    },
    "meta": {
      "language": "id",
      "generatedAt": "2025-12-03T07:30:16.000Z"
    }
  }
}
```

**Response (Error)** `404`:

```json
{
  "status": 404,
  "message": "History not found",
  "code": "NOT_FOUND"
}
```

**Response (Error)** `422` (id is not a cuid):

```json
{
  "status": 422,
  "message": "Validation failed",
  "code": "VALIDATION_FAILED"
}
```

**Notes**:

- The lookup is scoped to the authenticated user, so an id that exists but belongs to someone else returns 404. (The OpenAPI schema also declares a 403 response, but this handler never emits it.)
- 401 (`AUTH_REQUIRED`) is returned when the bearer token is missing or invalid.
- `imageUrl` is always a freshly presigned read URL.
- `meta.language` is not persisted, so the detail handler always reports `"id"`; `meta.generatedAt` is the item's `createdAt`.

## Source of truth

The live OpenAPI schema is served at `GET /docs/json`; the UI at `GET /docs`. This document mirrors the implementation and must be updated whenever routes, schemas, or error codes change.
