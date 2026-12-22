import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { notifyNote } from '@/lib/server/realtime'
import { destroyNote, getFolder, getNote, patchNote } from '@/lib/server/repo/notes'
import { notePatchSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

const named = (title: string) => (title ? `Nota ${title}` : 'Nota sem título')

// Fixar, mudar de pasta, mandar para as apagadas e recuperar.
export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, notePatchSchema)
  if (patch.folder_id && !(await getFolder(db, patch.folder_id))) return jsonError(404, 'Pasta não encontrada.')
  const note = await patchNote(db, id, patch)
  if (!note) return jsonError(404, 'Nota não encontrada.')
  if (patch.deleted !== undefined) {
    await recordChange(db, { action: patch.deleted ? 'apagou' : 'recuperou', entity: 'note', entity_id: id, summary: `${named(note.title)} ${patch.deleted ? 'apagada' : 'recuperada'}`, device: deviceFromRequest(req) })
  }
  await notifyNote({ id, version: -1, by: null })
  return NextResponse.json(note)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getNote(db, id)
  const r = before ? await destroyNote(db, id, new URL(req.url).searchParams.get('vazia') === '1') : 'not_found'
  if (r === 'not_found' || !before) return jsonError(404, 'Nota não encontrada.')
  if (r === 'in_use') return jsonError(409, 'Mande a nota para as apagadas antes de apagar de vez.')
  if (before.title) await recordChange(db, { action: 'apagou', entity: 'note', entity_id: id, summary: `${named(before.title)} apagada de vez`, device: deviceFromRequest(req) })
  await notifyNote({ id, version: -1, by: null })
  return NextResponse.json({ ok: true })
})
