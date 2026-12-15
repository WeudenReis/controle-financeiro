// Aplica as migrações no Postgres de produção: `npm run db:migrate` (precisa de DATABASE_URL).
import path from 'node:path'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { postgresPool } from './client'
import * as schema from './schema'
import { seedDefaults } from './seed'

async function main() {
  const url = (process.env.DATABASE_URL || '').trim()
  if (!url) {
    console.error('DATABASE_URL não definida. No modo local (PGlite) o banco migra sozinho ao subir o app.')
    process.exit(1)
  }
  const client = postgresPool(url, 1)
  try {
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') })
    await seedDefaults(db)
    console.log('Migrações aplicadas.')
  } finally {
    await client.end()
  }
}

main().catch(err => {
  console.error('Falha ao migrar:', err instanceof Error ? err.message : err)
  process.exit(1)
})
