import { NextResponse } from 'next/server'
import { bearerIs } from '@/lib/server/access-code'
import { api, jsonError } from '@/lib/server/http'
import { runSync } from '@/lib/server/sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Importação diária (cron da Vercel manda Authorization: Bearer $CRON_SECRET).
export const GET = api(async (req, { db }) => {
  const secret = (process.env.CRON_SECRET || '').trim()
  if (!secret) return jsonError(503, 'CRON_SECRET não configurado: a importação agendada está desligada.')
  if (!bearerIs(req, secret)) return jsonError(401, 'Não autorizado.')
  const summary = await runSync(db, { trigger: 'cron', force: true, refresh: true })
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } })
})
