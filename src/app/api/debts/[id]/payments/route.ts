import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { debtPaymentSchema } from '@/lib/server/schemas'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { addDebtPayment, getDebt } from '@/lib/server/repo/debts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const payment = await addDebtPayment(db, id, await readBody(req, debtPaymentSchema))
  if (!payment) return jsonError(404, 'Dívida não encontrada.')
  const debt = await getDebt(db, id)
  await recordChange(db, { action: 'criou', entity: 'debt', entity_id: id, summary: `Pagamento de ${formatBRL(payment.amount)} na dívida ${debt?.name ?? ''}`.trim(), device: deviceFromRequest(req) })
  // o banco pode já ter trazido este mesmo pagamento
  await recordPlanDebts(db, deviceFromRequest(req))
  return NextResponse.json(payment, { status: 201 })
})
