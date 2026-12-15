import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { cardPatchSchema } from '@/lib/server/schemas'
import { deleteCard, getCard, getColumn, updateCard } from '@/lib/server/repo/boards'
import { getGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

// Mover = mandar column_id e/ou position.
export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, cardPatchSchema)
  const before = await getCard(db, id)
  if (!before) return jsonError(404, 'Cartão não encontrado.')
  const newCol = patch.column_id !== undefined ? await getColumn(db, patch.column_id) : null
  if (patch.column_id !== undefined && !newCol) return jsonError(404, 'Coluna não encontrada.')
  if (patch.goal_id && !(await getGoal(db, patch.goal_id))) return jsonError(404, 'Meta não encontrada.')
  const card = await updateCard(db, id, patch)
  if (!card) return jsonError(404, 'Cartão não encontrado.')
  const trocouColuna = newCol !== null && patch.column_id !== before.column_id
  await recordChange(db, {
    action: trocouColuna ? 'moveu' : 'alterou',
    entity: 'card',
    entity_id: id,
    summary: trocouColuna ? `Cartão ${card.title} movido para ${newCol.name}` : `Cartão ${card.title} alterado`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(card)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getCard(db, id)
  if (!before || !(await deleteCard(db, id))) return jsonError(404, 'Cartão não encontrado.')
  await recordChange(db, { action: 'apagou', entity: 'card', entity_id: id, summary: `Cartão ${before.title} apagado`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
