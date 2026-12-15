import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { columnCreateSchema } from '@/lib/server/schemas'
import { createColumn, getBoard } from '@/lib/server/repo/boards'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const { name } = await readBody(req, columnCreateSchema)
  const board = await getBoard(db, id)
  if (!board) return jsonError(404, 'Quadro não encontrado.')
  const col = await createColumn(db, id, name)
  await recordChange(db, { action: 'criou', entity: 'board', entity_id: id, summary: `Coluna ${col.name} criada no quadro ${board.name}`, device: deviceFromRequest(req) })
  return NextResponse.json({ ...col, cards: [] }, { status: 201 })
})
