import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { boardPatchSchema } from '@/lib/server/schemas'
import { deleteBoard, getBoard, renameBoard } from '@/lib/server/repo/boards'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, boardPatchSchema)
  const before = await getBoard(db, id)
  const b = await renameBoard(db, id, patch)
  if (!b || !before) return jsonError(404, 'Quadro não encontrado.')
  await recordChange(db, {
    action: 'alterou',
    entity: 'board',
    entity_id: id,
    summary: before.name !== b.name ? `Quadro ${before.name} renomeado para ${b.name}` : `Quadro ${b.name} reordenado`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(b)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getBoard(db, id)
  const r = await deleteBoard(db, id)
  if (r === 'not_found') return jsonError(404, 'Quadro não encontrado.')
  if (r === 'last') return jsonError(409, 'Este é o último quadro e não pode ser apagado.')
  await recordChange(db, { action: 'apagou', entity: 'board', entity_id: id, summary: `Quadro ${before?.name ?? ''} apagado`.replace('  ', ' '), device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
