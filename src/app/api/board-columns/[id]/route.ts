import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { columnPatchSchema } from '@/lib/server/schemas'
import { deleteColumn, getColumn, updateColumn } from '@/lib/server/repo/boards'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, columnPatchSchema)
  const before = await getColumn(db, id)
  const col = await updateColumn(db, id, patch)
  if (!col || !before) return jsonError(404, 'Coluna não encontrada.')
  await recordChange(db, {
    action: 'alterou',
    entity: 'board',
    entity_id: col.board_id,
    summary: before.name !== col.name ? `Coluna ${before.name} renomeada para ${col.name}` : `Coluna ${col.name} reordenada`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(col)
})

// Apaga a coluna e os cartões dela. A última coluna de um quadro não se apaga.
export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getColumn(db, id)
  const r = await deleteColumn(db, id)
  if (r.result === 'not_found') return jsonError(404, 'Coluna não encontrada.')
  if (r.result === 'last') return jsonError(409, 'Esta é a última coluna do quadro e não pode ser apagada.')
  const extra = r.cards > 0 ? ` e ${r.cards === 1 ? '1 cartão' : `${r.cards} cartões`}` : ''
  await recordChange(db, { action: 'apagou', entity: 'board', entity_id: before?.board_id ?? null, summary: `Coluna ${before?.name ?? ''} apagada${extra}`.replace('  ', ' '), device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
