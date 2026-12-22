import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { notifyNote } from '@/lib/server/realtime'
import { deleteReminder, getReminder, updateReminder } from '@/lib/server/repo/reminders'
import { reminderUpdateSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PUT = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const out = await updateReminder(db, id, await readBody(req, reminderUpdateSchema))
  if (!out) return jsonError(404, 'Lembrete não encontrado.')
  await recordChange(db, { action: 'alterou', entity: 'reminder', entity_id: id, summary: `Lembrete ${out.reminder.text} alterado`, device: deviceFromRequest(req) })
  if (out.note) await notifyNote({ ...out.note, by: null })
  return NextResponse.json(out.reminder)
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getReminder(db, id)
  if (!before || !(await deleteReminder(db, id))) return jsonError(404, 'Lembrete não encontrado.')
  await recordChange(db, { action: 'apagou', entity: 'reminder', entity_id: id, summary: `Lembrete ${before.text} apagado`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
