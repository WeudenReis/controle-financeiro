// Conexão com o banco. Sem DATABASE_URL (ou vazia): PGlite (Postgres embutido) gravando em
// POUPI_DATA_DIR (padrão .dados/pglite), que migra sozinho na primeira chamada.
// Com DATABASE_URL: Postgres de verdade pelo driver pg, via pooler de transação;
// nesse modo as migrações rodam por `npm run db:migrate`.
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { Pool } from 'pg'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import * as schema from './schema'
import { seedDefaults } from './seed'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

export const MIGRATIONS_FOLDER = path.join(process.cwd(), 'drizzle')

interface Holder {
  poupiDb?: Promise<Db>
  poupiTestDb?: Db | null
}
// `next dev` recarrega os módulos; o banco fica guardado em globalThis para não abrir duas vezes
const g = globalThis as unknown as Holder

async function openPglite(dataDir: string): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ])
  // o PGlite não cria pastas pais sozinho (ex.: .dados/ ainda não existe)
  mkdirSync(path.dirname(path.resolve(dataDir)), { recursive: true })
  const client = new PGlite(dataDir)
  await client.waitReady
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  await seedDefaults(db)
  return db
}

// Driver `pg`, de propósito. O postgres-js empilha consultas na mesma conexão sem esperar a resposta, e o
// pooler de transação do Supabase trava com isso (medido em 15/12/2026): a tela nunca carregava.
// O certificado do pooler é da própria Supabase (fora da lista pública): a conexão é cifrada, sem conferir a emissora.
export function postgresPool(url: string, max = 3): Pool {
  const u = new URL(url)
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
  u.search = ''
  const pool = new Pool({
    connectionString: u.toString(),
    ssl: local ? undefined : { rejectUnauthorized: false },
    max,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    // uma consulta presa vira erro (e a tela oferece tentar de novo) em vez de espera sem fim
    query_timeout: 25_000,
  })
  // conexão ociosa derrubada pelo pooler: o pool abre outra; sem este ouvinte o processo cairia
  pool.on('error', err => console.error('Conexão ociosa com o banco caiu:', err.message))
  return pool
}

async function openPostgres(url: string): Promise<Db> {
  const { drizzle } = await import('drizzle-orm/node-postgres')
  return drizzle(postgresPool(url), { schema })
}

export function getDb(): Promise<Db> {
  if (g.poupiTestDb) return Promise.resolve(g.poupiTestDb)
  if (!g.poupiDb) {
    const url = (process.env.DATABASE_URL || '').trim()
    // publicado sem banco, gravaria num disco que some: melhor falhar na cara
    if (!url && process.env.VERCEL) return Promise.reject(new Error('DATABASE_URL não definida no servidor.'))
    const promise = url ? openPostgres(url) : openPglite(process.env.POUPI_DATA_DIR || '.dados/pglite')
    // se falhar na abertura, não guarda a promessa quebrada: a próxima chamada tenta de novo
    promise.catch(() => {
      if (g.poupiDb === promise) g.poupiDb = undefined
    })
    g.poupiDb = promise
  }
  return g.poupiDb
}

// Com TEST_DATABASE_URL (Postgres de verdade, usuário administrador), cada teste ganha um banco novo
// e entra nele com um usuário comum, dono só do que criar: é como o app roda em produção.
async function createPostgresTestDb(adminUrl: string): Promise<Db> {
  const [{ drizzle }, { migrate }] = await Promise.all([import('drizzle-orm/node-postgres'), import('drizzle-orm/node-postgres/migrator')])
  const name = `poupi_t_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const admin = postgresPool(adminUrl, 1)
  await admin.query(`do $$ begin create role poupi_app login password 'teste-local'; exception when duplicate_object or unique_violation then null; end $$`)
  await admin.query(`create database ${name}`)
  await admin.query(`grant create on database ${name} to poupi_app`)
  await admin.end()
  const url = new URL(adminUrl)
  url.pathname = `/${name}`
  url.username = 'poupi_app'
  url.password = 'teste-local'
  const db = drizzle(postgresPool(url.toString()), { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  await seedDefaults(db)
  return db
}

// Banco PGlite em memória, já migrado e com as categorias padrão. Só para testes.
export async function createTestDb(): Promise<Db> {
  if (process.env.TEST_DATABASE_URL) return createPostgresTestDb(process.env.TEST_DATABASE_URL)
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ])
  const client = new PGlite()
  await client.waitReady
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  await seedDefaults(db)
  return db
}

// Faz as rotas usarem este banco (passe null para voltar ao normal). Só para testes.
export function setDbForTests(db: Db | null): void {
  g.poupiTestDb = db
}
