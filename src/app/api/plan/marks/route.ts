import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { monthLabel } from '@/lib/domain/dates'
import { api, jsonError, readBody } from '@/lib/server/http'
import { getPlanItem, setPlanMark } from '@/lib/server/repo/plan'
import { planMarkSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const PUT = api(async (req, { db }) => {
  const mark = await readBody(req, planMarkSchema)
  const item = await getPlanItem(db, mark.item_id)
  if (!item || item.kind === 'reserva') return jsonError(404, 'Conta não encontrada no plano.')
  await setPlanMark(db, mark)
  const done = item.kind === 'entrada' ? 'marcada como recebida' : 'marcada como paga'
  const what = mark.state === 'pago' ? done : mark.state === 'pulado' ? 'fica fora do mês' : 'voltou para o plano'
  await recordChange(db, { action: 'alterou', entity: 'plan', entity_id: item.id, summary: `${item.name}: ${what} (${monthLabel(mark.month)})`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
