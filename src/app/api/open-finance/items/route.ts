import { NextResponse } from 'next/server'
import { api, readBody } from '@/lib/server/http'
import { registerBank } from '@/lib/server/repo/banks'
import { bankItemSchema } from '@/lib/server/schemas'
import { runSync } from '@/lib/server/sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Registra o banco que acabou de ser conectado no widget e importa só ele.
export const POST = api(async (req, { db }) => {
  const { itemId, name } = await readBody(req, bankItemSchema)
  await registerBank(db, { itemId, name })
  const summary = await runSync(db, { trigger: 'manual', force: true, itemId })
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } })
})
