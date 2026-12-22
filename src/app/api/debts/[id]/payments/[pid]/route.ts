import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, idParam, isUuid, jsonError } from '@/lib/server/http'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { getDebt } from '@/lib/server/repo/debts'
import { deleteDebtPayment } from '@/lib/server/repo/plan'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const DELETE = api<{ id: string; pid: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const removed = isUuid(params.pid) ? await deleteDebtPayment(db, id, params.pid) : null
  if (!removed) return jsonError(404, 'Pagamento não encontrado.')
  const debt = await getDebt(db, id)
  await recordChange(db, { action: 'apagou', entity: 'debt', entity_id: id, summary: `Pagamento de ${formatBRL(removed.amount)} removido da dívida ${debt?.name ?? ''}`.trim(), device: deviceFromRequest(req) })
  await recordPlanDebts(db, deviceFromRequest(req))
  return NextResponse.json({ ok: true })
})
