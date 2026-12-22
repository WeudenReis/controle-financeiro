import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { categorizeSchema } from '@/lib/server/schemas'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { categorizeTransaction } from '@/lib/server/repo/rules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Troca categoria e/ou natureza e, se pedido, cria a regra e aplica aos parecidos.
export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const input = await readBody(req, categorizeSchema)
  const result = await categorizeTransaction(db, id, input)
  if (!result) return jsonError(404, 'Lançamento não encontrado.')
  const n = result.updated
  const quais = n === 1 ? '1 lançamento' : `${n} lançamentos`
  const partes: string[] = []
  if (input.category !== undefined) partes.push(`Categoria de ${quais} alterada para ${input.category}`)
  if (input.nature !== undefined) partes.push(`Natureza de ${quais} alterada para ${input.nature}`)
  await recordChange(db, {
    action: 'alterou',
    entity: 'transaction',
    entity_id: id,
    summary: partes.join('. '),
    device: deviceFromRequest(req),
    data: { apply_to_similar: input.apply_to_similar, updated: n },
  })
  if (input.nature !== undefined) await recordPlanDebts(db, deviceFromRequest(req))
  return NextResponse.json(result)
})
