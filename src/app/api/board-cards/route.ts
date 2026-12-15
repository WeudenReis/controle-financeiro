import { NextResponse } from 'next/server'
import { formatBRL } from '@/lib/domain/money'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError, readBody } from '@/lib/server/http'
import { cardCreateSchema } from '@/lib/server/schemas'
import { createCard, getColumn } from '@/lib/server/repo/boards'
import { getGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const input = await readBody(req, cardCreateSchema)
  const col = await getColumn(db, input.column_id)
  if (!col) return jsonError(404, 'Coluna não encontrada.')
  if (input.goal_id && !(await getGoal(db, input.goal_id))) return jsonError(404, 'Meta não encontrada.')
  const card = await createCard(db, input)
  const valor = card.amount !== null ? ` (${formatBRL(card.amount)})` : ''
  await recordChange(db, { action: 'criou', entity: 'card', entity_id: card.id, summary: `Cartão ${card.title}${valor} criado em ${col.name}`, device: deviceFromRequest(req) })
  return NextResponse.json(card, { status: 201 })
})
