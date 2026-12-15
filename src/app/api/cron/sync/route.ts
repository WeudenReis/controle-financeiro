import { createHash, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { api, jsonError } from '@/lib/server/http'
import { runSync } from '@/lib/server/sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

// compara pelo hash: mesmo tamanho sempre e tempo constante
function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

// Importação diária (cron da Vercel manda Authorization: Bearer $CRON_SECRET).
export const GET = api(async (req, { db }) => {
  const secret = (process.env.CRON_SECRET || '').trim()
  if (!secret) return jsonError(503, 'CRON_SECRET não configurado: a importação agendada está desligada.')
  const header = req.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!sameSecret(token, secret)) return jsonError(401, 'Não autorizado.')
  const summary = await runSync(db, { trigger: 'cron', force: true, refresh: true })
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } })
})
