# NoCap.AI Backend (Elysia + Bun)

Backend API for a Marketing Sosmed App: auth, image uploads, AI-assisted content generation, and engagement analytics.

## Tech Stack

- Runtime: Bun
- Framework: Elysia
- DB: Postgres (via Prisma)
- Auth: Better Auth
- Docs: @elysiajs/openapi (Swagger UI)

## Getting Started

### Prerequisites

- Bun installed:
  curl -fsSL <https://bun.sh/install> | bash
- Postgres and S3-compatible storage running (see root [docker-compose.yml](docker-compose.yml))

### Install

```bash
bun install
```

### Environment

Copy and configure environment variables:

```bash
cp .env.example .env
# edit .env with DB url, auth secrets, S3/R2 credentials, etc.
```

### Development

```bash
docker compose up -d      # infra only: Postgres + Silo (MinIO API); creates the dev bucket
bun run dev               # API runs on the host against the compose services
# open http://localhost:3000
# OpenAPI docs at http://localhost:3000/docs
```

Compose is env-driven (`POSTGRES_*`, `MINIO_ROOT_*`, `S3_*`) with healthchecks and named volumes. The `Silo` image is the same pinned release used in the Déclic stack. Credentials in `.env.example` are throwaway local defaults. Never reuse them outside local development.

### Database (Prisma)

```bash
# generate client
bun prisma generate

# run migrations
bun prisma migrate dev

```

## Project Structure

We use feature based architecture

```text
├── .env
├── .env.example
├── contract.md
├── package.json
├── prisma
│   ├── migrations
│   └── schema.prisma
├── prisma.config.ts
├── README.md
├── src
│   ├── config
│   │   ├── auth.ts
│   │   ├── db.ts
│   │   ├── fetcher.ts
│   │   └── s3.ts
│   ├── features
│   │   ├── generate
│   │   └── upload
│   ├── app.ts        # Elysia app factory (no listener)
│   ├── server.ts     # process bootstrap: listen(env.PORT)
│   ├── plugins
│   └── shared
├── ...
├── tsconfig.json
└── vercel.json
```

## Features

- Auth
  - Email/Password
  - Google OAuth
- Image Post
  - Upload Image (presigned URL)
  - Caption Generation
  - Song Recommendation
  - Topic Generation
  - History Generation
- Engagement Analytics

## API Contract

See contract.md for endpoint shapes and example payloads/responses.

## OpenAPI

- Tags grouped by features in src/plugins/open-api.ts
- Route schemas (body, response, detail) live next to controllers (e.g., src/features/upload)

## Scripts

```bash
# start dev (watch)
bun run dev

# start production
bun run start

# generate Prisma client / typecheck / lint
bun run build
bun run typecheck
bun run lint

# unit tests (no database or S3 required)
bun test
```

CI runs install, Prisma generate, typecheck, lint and tests on every push/PR.

## Deployment Notes

- In production, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `TRUSTED_ORIGINS` are required; cross-origin requests are denied when `TRUSTED_ORIGINS` is empty.
- Protect object storage keys: generation and access URLs are scoped to the authenticated user.
- Configure TLS/HTTPS and reverse proxy (e.g., Nginx).
- Enable health endpoints and monitoring.
