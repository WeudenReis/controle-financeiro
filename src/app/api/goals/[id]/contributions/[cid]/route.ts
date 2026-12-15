import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, idParam, isUuid, jsonError } from '@/lib/server/http'
import { deleteContribution, getGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const DELETE = api<{ id: string; cid: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  if (!isUuid(params.cid)) return jsonError(404, 'Aporte não encontrado.')
  const goal = await getGoal(db, id)
  const aporte = goal?.contributions.find(c => c.id === params.cid)
  if (!(await deleteContribution(db, id, params.cid))) return jsonError(404, 'Aporte não encontrado.')
  await recordChange(db, {
    action: 'apagou',
    entity: 'goal',
    entity_id: id,
    summary: `Aporte de ${formatBRL(Math.abs(aporte?.amount ?? 0))} removido da meta ${goal?.name ?? ''}`.replace('  ', ' '),
    device: deviceFromRequest(req),
  })
  return NextResponse.json({ ok: true })
})
