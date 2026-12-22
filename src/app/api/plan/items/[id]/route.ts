import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { assertDebt } from '@/lib/server/repo/debts'
import { deletePlanItem, getPlanItem, updatePlanItem } from '@/lib/server/repo/plan'
import { planItemPatchSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, planItemPatchSchema)
  await assertDebt(db, patch.debt_id)
  const item = await updatePlanItem(db, id, patch)
  if (!item) return jsonError(404, 'Conta não encontrada no plano.')
  const device = deviceFromRequest(req)
  await recordChange(db, { action: 'alterou', entity: 'plan', entity_id: id, summary: `${item.name}: mudança no plano do mês`, device })
  if (item.debt_id) await recordPlanDebts(db, device)
  return NextResponse.json(item)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getPlanItem(db, id)
  if (!before || !(await deletePlanItem(db, id))) return jsonError(404, 'Conta não encontrada no plano.')
  await recordChange(db, { action: 'apagou', entity: 'plan', entity_id: id, summary: `${before.name} saiu do plano do mês`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
