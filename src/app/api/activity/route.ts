import { NextResponse } from 'next/server'
import { z } from 'zod'
import { api, parse } from '@/lib/server/http'
import { ACTIVITY_MAX_LIMIT, listActivity } from '@/lib/server/repo/activity'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const querySchema = z.object({
  limit: z.coerce.number({ error: 'limit inválido.' }).int({ error: 'limit inválido.' }).min(1, { error: 'limit inválido.' }).max(ACTIVITY_MAX_LIMIT, { error: `limit máximo é ${ACTIVITY_MAX_LIMIT}.` }).default(50),
  before: z.iso.datetime({ error: 'before precisa ser uma data ISO com hora.' }).optional(),
})

// Da mais nova para a mais velha. `before` = "at" da última entrada já recebida.
export const GET = api(async (req, { db }) => {
  const sp = new URL(req.url).searchParams
  const q = parse(querySchema, {
    limit: sp.get('limit') ?? undefined,
    before: sp.get('before') ?? undefined,
  })
  const entries = await listActivity(db, { limit: q.limit, before: q.before ? new Date(q.before) : null })
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'no-store' } })
})
