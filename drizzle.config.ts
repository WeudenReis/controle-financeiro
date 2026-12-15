import { defineConfig } from 'drizzle-kit'

// Só gera a migração SQL a partir do schema (não conecta ao banco).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/server/db/schema.ts',
  out: './drizzle',
  schemaFilter: ['poupi'],
})
