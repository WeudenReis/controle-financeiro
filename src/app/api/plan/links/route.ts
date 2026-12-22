import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, jsonError, readBody } from '@/lib/server/http'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { getPlanItem, setPlanLink } from '@/lib/server/repo/plan'
import { getTransaction } from '@/lib/server/repo/transactions'
import { planLinkSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const PUT = api(async (req, { db }) => {
  const link = await readBody(req, planLinkSchema)
  const tx = await getTransaction(db, link.transaction_id)
  if (!tx) return jsonError(404, 'Lançamento não encontrado.')
  const item = link.item_id ? await getPlanItem(db, link.item_id) : null
  if (link.item_id && (!item || item.kind === 'reserva')) return jsonError(404, 'Conta não encontrada no plano.')
  if (item && (item.kind === 'entrada') !== (tx.type === 'receita')) return jsonError(400, item.kind === 'entrada' ? 'Escolha um lançamento de entrada.' : 'Escolha um lançamento de saída.')
  await setPlanLink(db, link)
  const device = deviceFromRequest(req)
  await recordChange(db, { action: 'alterou', entity: 'plan', entity_id: link.item_id, summary: item ? `${formatBRL(tx.amount)} do extrato ligado a ${item.name}` : `${formatBRL(tx.amount)} do extrato saiu do plano do mês`, device })
  if (item?.debt_id) await recordPlanDebts(db, device)
  return NextResponse.json({ ok: true })
})
