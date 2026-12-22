import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { debtPatchSchema } from '@/lib/server/schemas'
import { deleteDebt, getDebt, updateDebt } from '@/lib/server/repo/debts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const debt = await updateDebt(db, id, await readBody(req, debtPatchSchema))
  if (!debt) return jsonError(404, 'Dívida não encontrada.')
  await recordChange(db, { action: 'alterou', entity: 'debt', entity_id: id, summary: `Dívida ${debt.name} alterada`, device: deviceFromRequest(req) })
  return NextResponse.json(debt)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getDebt(db, id)
  if (!before || !(await deleteDebt(db, id))) return jsonError(404, 'Dívida não encontrada.')
  await recordChange(db, { action: 'apagou', entity: 'debt', entity_id: id, summary: `Dívida ${before.name} apagada`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
