import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` writes a new SQL migration to ./migrations after a schema change.
// Wrangler applies them: `pnpm db:migrate` (local) or in CI on deploy.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './migrations',
});
