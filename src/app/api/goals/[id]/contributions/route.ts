import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { contributionSchema } from '@/lib/server/schemas'
import { addContribution, getGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// { amount, date?, note? }: valor negativo é retirada.
export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const input = await readBody(req, contributionSchema)
  const c = await addContribution(db, id, input)
  if (!c) return jsonError(404, 'Meta não encontrada.')
  const goal = await getGoal(db, id)
  const nome = goal?.name ?? 'da meta'
  await recordChange(db, {
    action: 'criou',
    entity: 'goal',
    entity_id: id,
    summary: c.amount >= 0 ? `Aporte de ${formatBRL(c.amount)} na meta ${nome}` : `Retirada de ${formatBRL(Math.abs(c.amount))} da meta ${nome}`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(c, { status: 201 })
})
