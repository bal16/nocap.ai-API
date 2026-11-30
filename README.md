<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/gradient.svg?title=NoCap.AI%20API&subtitle=Backend%20API%20for%20social%20media%20marketing%2C%20S3%20uploads%2C%20AI%20generation%20%26%20analytics.&logo=bun&mode=dark&theme=zinc" />
  <img alt="NoCap.AI API" src="https://shieldcn.dev/header/gradient.svg?title=NoCap.AI%20API&subtitle=Backend%20API%20for%20social%20media%20marketing%2C%20S3%20uploads%2C%20AI%20generation%20%26%20analytics.&logo=bun&mode=light&theme=zinc" />
</picture>

<br />

<a href="https://github.com/bal16/nocap.ai-API/actions/workflows/ci.yml">
  <img alt="CI" src="https://shieldcn.dev/github/ci/bal16/nocap.ai-API.svg?variant=secondary" />
</a>
<a href="https://github.com/bal16/nocap.ai-API/commits/main">
  <img alt="Last Commit" src="https://shieldcn.dev/github/last-commit/bal16/nocap.ai-API.svg?variant=secondary" />
</a>
<a href="https://github.com/bal16/nocap.ai-API/stargazers">
  <img alt="GitHub Stars" src="https://shieldcn.dev/github/stars/bal16/nocap.ai-API.svg?variant=secondary" />
</a>
<a href="./LICENSE.md">
  <img alt="License" src="https://shieldcn.dev/github/license/bal16/nocap.ai-API.svg?variant=secondary" />
</a>

<br />

<img alt="Bun 1.4.5+" src="https://shieldcn.dev/badge/Bun-1.4.5%2B-000000.svg?variant=branded&logo=bun&logoColor=white" />
<img alt="Elysia 1.4.32" src="https://shieldcn.dev/badge/Elysia-1.4.32-3B82F6.svg?variant=branded" />
<img alt="TypeScript" src="https://shieldcn.dev/badge/TypeScript-5-3178C6.svg?variant=branded&logo=typescript&logoColor=white" />
<img alt="Prisma 7.10" src="https://shieldcn.dev/badge/Prisma-7.10-2D3748.svg?variant=branded&logo=prisma&logoColor=white" />
<img alt="PostgreSQL 16" src="https://shieldcn.dev/badge/PostgreSQL-16-4169E1.svg?variant=branded&logo=postgresql&logoColor=white" />
<img alt="Better Auth 1.7" src="https://shieldcn.dev/badge/Better%20Auth-1.7-000000.svg?variant=branded" />
<img alt="OpenAPI" src="https://shieldcn.dev/badge/OpenAPI-Docs-6BA539.svg?variant=branded&logo=openapiinitiative&logoColor=white" />

</div>

Backend API for **NoCap.AI**, a social media marketing platform featuring authentication, presigned S3 image uploads, AI-assisted content generation, and engagement analytics.

## Tech Stack

- **Runtime**: Bun (`>=1.4.5`)
- **Framework**: Elysia (`1.4.32`)
- **Database & ORM**: PostgreSQL 16 + Prisma (`7.10.1` via `@prisma/adapter-pg`)
- **Authentication**: Better Auth (`1.7.29`)
- **Storage**: S3-compatible object storage (`@aws-sdk/client-s3`)
- **API Docs**: `@elysiajs/openapi` (OpenAPI / Swagger UI)

## Features

- **Auth**
  - Email & password
  - Google OAuth
- **Image Post & AI Generation**
  - Presigned S3 image upload
  - Caption generation, song recommendation, and topic generation (rate-limited at 5 requests/minute)
  - Generation history (paginated list & detail)
- **Engagement Analytics**

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) `>=1.4.5`:
  ```bash
  curl -fsSL https://bun.sh/install | bash
  ```
- PostgreSQL and S3-compatible storage (configured in [docker-compose.yml](./docker-compose.yml), which provisions Postgres 16, Silo/MinIO S3 storage, and `minio-init` for the `nocap-dev` bucket).

### Install

```bash
bun install
```

### Environment

Copy and configure environment variables:

```bash
cp .env.example .env
# Edit .env with DATABASE_URL, BETTER_AUTH_SECRET, S3_* credentials, etc.
```

> Credentials in `.env.example` are throwaway local defaults. Never reuse them outside local development.

### Development

```bash
docker compose up -d
# or: podman-compose up -d

bun run dev
# Server:       http://localhost:3000
# OpenAPI docs: http://localhost:3000/docs
```

### Database (Prisma)

Prisma 7 configuration lives in [prisma.config.ts](./prisma.config.ts).

```bash
# Generate Prisma client
bun run db:generate

# Run migrations
bunx prisma migrate dev
```

## Project Structure

Feature-based architecture:

```text
├── api
│   └── index.ts          # Vercel serverless entrypoint (imports dist/app)
├── docs
├── patches               # Patched dependencies (better-auth)
├── prisma
│   ├── migrations
│   └── schema.prisma
├── src
│   ├── config            # auth, db, fetcher, s3
│   ├── features          # feature modules (generate, upload, etc.)
│   ├── plugins           # cors, error-handler, logger, open-api, rate-limit
│   ├── shared            # env, cookie, shared helpers
│   ├── app.ts            # Elysia app factory (no listener)
│   └── server.ts         # process bootstrap: listen(env.PORT)
├── test                  # unit, integration & E2E tests
├── bunfig.toml
├── contract.md
├── docker-compose.yml
├── eslint.config.ts
├── package.json
├── prisma.config.ts
├── tsconfig.json
└── vercel.json
```

## API Contract & OpenAPI

- See [contract.md](./contract.md) for endpoint shapes and example payloads/responses.
- OpenAPI tags are grouped by feature in `src/plugins/open-api.ts`; route schemas live alongside feature controllers.

## Scripts

```bash
# Development & production
bun run dev           # start dev server (watch)
bun run start         # start production server (src/server.ts)
bun run db:generate   # generate Prisma client
bun run build         # generate Prisma client & bundle src/app.ts to dist/

# Testing
bun test              # run tests
bun run test:watch    # run tests in watch mode
bun run test:cov      # run tests with coverage

# Quality & dependencies
bun run typecheck     # TypeScript check (tsc --noEmit)
bun run lint          # ESLint check
bun run lint:fix      # ESLint auto-fix in src/
bun run format        # Prettier write
bun run format:check  # Prettier check
bun run deps:check    # check outdated dependencies (bun outdated)
bun run check         # full verification: build, typecheck, lint, format:check, test:cov
```

## CI & Deployment

- **CI** ([.github/workflows/ci.yml](./.github/workflows/ci.yml)): Runs `bun install --frozen-lockfile`, `bun run build`, `bun run typecheck`, `bun run lint`, `bun run format:check`, `bunx prisma db push`, and `bun run test:cov` against a PostgreSQL 16 service on every push/PR to `main` and `dev`.
- **Vercel**: Configured via [vercel.json](./vercel.json) (`bunVersion: "1.4.x"`) routing all requests to [api/index.ts](./api/index.ts), which serves the prebuilt `dist/app` bundle.
- **Production notes**:
  - `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `TRUSTED_ORIGINS` are required; cross-origin requests are denied when `TRUSTED_ORIGINS` is empty.
  - Object storage keys and presigned URLs are scoped to the authenticated user.
  - Configure TLS/HTTPS and monitor health endpoints in production.
