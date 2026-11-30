import app from '../src/app';

// Vercel function entrypoint. Re-exporting the same Elysia app keeps all routes
// unchanged; living under api/ lets vercel.json force-include scoped packages
// that Vercel's file tracer otherwise omits from the serverless bundle.
export default app;
