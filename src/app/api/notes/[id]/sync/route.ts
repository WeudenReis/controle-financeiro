import { NextResponse } from 'next/server'
import type { NoteSyncResult } from '@/types/finance'
import { NOTE_FORMAT } from '@/lib/domain/notes'
import { announce, deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { notifyNote } from '@/lib/server/realtime'
import { syncNote } from '@/lib/server/repo/notes'
import { noteSyncSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

// Uma chamada só para mandar o que foi escrito e receber o que falta.
export const POST = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const { format, ...input } = await readBody(req, noteSyncSchema)
  // o que ele escreveu continua guardado no aparelho e sobe depois de recarregar
  if (format < NOTE_FORMAT) return jsonError(400, 'O Poupi foi atualizado. Feche e abra de novo para continuar a nota.')
  const { created, changed, reminders, ...result } = await syncNote(db, id, input)
  // digitar não vai para a Atividade: só o nascimento da nota
  if (created) await recordChange(db, { action: 'criou', entity: 'note', entity_id: id, summary: 'Nota criada', device: deviceFromRequest(req) })
  else if (reminders) await announce(db)
  if (changed || created) await notifyNote({ id, version: result.version, by: input.by })
  return NextResponse.json(result satisfies NoteSyncResult, { headers: { 'Cache-Control': 'no-store' } })
})
