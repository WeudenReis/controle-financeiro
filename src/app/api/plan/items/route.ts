import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { createPlanItem } from '@/lib/server/repo/plan'
import { assertDebt } from '@/lib/server/repo/debts'
import { planItemSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const input = await readBody(req, planItemSchema)
  await assertDebt(db, input.debt_id)
  const item = await createPlanItem(db, input)
  const device = deviceFromRequest(req)
  await recordChange(db, { action: 'criou', entity: 'plan', entity_id: item.id, summary: `${item.name} entrou no plano do mês`, device })
  if (item.debt_id) await recordPlanDebts(db, device)
  return NextResponse.json(item, { status: 201 })
})
