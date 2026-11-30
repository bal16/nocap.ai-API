// Vercel function entrypoint. The app is bundled by `bun run build` so its
// dependencies (notably @better-auth/*) don't rely on Vercel's file tracer.
import app from '../dist/app';

export default app;
