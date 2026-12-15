import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { goalPatchSchema } from '@/lib/server/schemas'
import { deleteGoal, getGoal, updateGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, goalPatchSchema)
  const goal = await updateGoal(db, id, patch)
  if (!goal) return jsonError(404, 'Meta não encontrada.')
  await recordChange(db, {
    action: 'alterou',
    entity: 'goal',
    entity_id: id,
    summary: patch.archived === true ? `Meta ${goal.name} arquivada` : patch.archived === false ? `Meta ${goal.name} reativada` : `Meta ${goal.name} alterada`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(goal)
})

// Apaga a meta e os aportes dela (cascata).
export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getGoal(db, id)
  if (!(await deleteGoal(db, id))) return jsonError(404, 'Meta não encontrada.')
  await recordChange(db, { action: 'apagou', entity: 'goal', entity_id: id, summary: `Meta ${before?.name ?? ''} apagada`.replace('  ', ' '), device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
