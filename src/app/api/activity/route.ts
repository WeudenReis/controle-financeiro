import { NextResponse } from 'next/server'
import { z } from 'zod'
import type { ActivityEntity } from '@/types/finance'
import { api, parse } from '@/lib/server/http'
import { dateSchema } from '@/lib/server/schemas'
import { ACTIVITY_MAX_LIMIT, listActivity } from '@/lib/server/repo/activity'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ENTITIES = ['transaction', 'category', 'rule', 'recurrence', 'goal', 'debt', 'plan', 'budget', 'settings', 'bank', 'wallet', 'sync', 'session', 'board', 'card', 'note', 'reminder'] as const satisfies readonly ActivityEntity[]

const querySchema = z.object({
  limit: z.coerce.number({ error: 'limit inválido.' }).int({ error: 'limit inválido.' }).min(1, { error: 'limit inválido.' }).max(ACTIVITY_MAX_LIMIT, { error: `limit máximo é ${ACTIVITY_MAX_LIMIT}.` }).default(50),
  page: z.coerce.number({ error: 'page inválida.' }).int({ error: 'page inválida.' }).min(1, { error: 'page inválida.' }).max(100_000, { error: 'page inválida.' }).default(1),
  q: z.string().max(100, { error: 'Busca longa demais.' }).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  entities: z
    .string()
    .transform(s => s.split(',').filter(Boolean))
    .pipe(z.array(z.enum(ENTITIES, { error: 'Tipo inválido.' })))
    .optional(),
  before: z.iso.datetime({ error: 'before precisa ser uma data ISO com hora.' }).optional(),
})

// Da mais nova para a mais velha, em páginas, com busca, período e tipo. `total` conta o filtro inteiro.
export const GET = api(async (req, { db }) => {
  const sp = new URL(req.url).searchParams
  const q = parse(querySchema, {
    limit: sp.get('limit') ?? undefined,
    before: sp.get('before') ?? undefined,
    page: sp.get('page') ?? undefined,
    q: sp.get('q') ?? undefined,
    from: sp.get('from') ?? undefined,
    to: sp.get('to') ?? undefined,
    entities: sp.get('entities') ?? undefined,
  })
  const result = await listActivity(db, { ...q, before: q.before ? new Date(q.before) : null })
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
})
