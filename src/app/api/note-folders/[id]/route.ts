import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { deleteFolder, getFolder, renameFolder } from '@/lib/server/repo/notes'
import { noteFolderSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const { name } = await readBody(req, noteFolderSchema)
  const folder = await renameFolder(db, id, name)
  if (!folder) return jsonError(404, 'Pasta não encontrada.')
  await recordChange(db, { action: 'alterou', entity: 'note', entity_id: id, summary: `Pasta das notas renomeada para ${name}`, device: deviceFromRequest(req) })
  return NextResponse.json(folder)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getFolder(db, id)
  if (!before || !(await deleteFolder(db, id))) return jsonError(404, 'Pasta não encontrada.')
  await recordChange(db, { action: 'apagou', entity: 'note', entity_id: id, summary: `Pasta ${before.name} apagada, notas mantidas`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
