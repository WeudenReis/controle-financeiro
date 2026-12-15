import { NextResponse } from 'next/server'
import { api, readOptionalBody } from '@/lib/server/http'
import { syncBodySchema } from '@/lib/server/schemas'
import { runSync } from '@/lib/server/sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// buscar dados novos nos bancos pode demorar
export const maxDuration = 300

// Importa os bancos. Sem `force`, pula se a última importação boa tem menos de 6 h.
// "Importar agora" (force ou refresh) conta como manual; a abertura do app conta como automática.
export const POST = api(async (req, { db }) => {
  const { force, refresh } = await readOptionalBody(req, syncBodySchema)
  const summary = await runSync(db, { trigger: force || refresh ? 'manual' : 'auto', force, refresh })
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } })
})
