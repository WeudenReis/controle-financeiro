import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError } from '@/lib/server/http'
import { notifyNote } from '@/lib/server/realtime'
import { finishReminder, reopenReminder, type ReminderOutcome } from '@/lib/server/repo/reminders'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

const mark = (done: boolean) =>
  api<P>(async (req, { db, params }) => {
    const id = idParam(params)
    const q = new URL(req.url).searchParams
    const out: ReminderOutcome | null = done ? await finishReminder(db, id, { rung: q.has('tocou'), seen: q.get('visto') }) : await reopenReminder(db, id)
    if (!out) return jsonError(404, 'Lembrete não encontrado.')
    await recordChange(db, { action: done ? 'concluiu' : 'reabriu', entity: 'reminder', entity_id: id, summary: `Lembrete ${out.reminder.text} ${done ? 'concluído' : 'reaberto'}`, device: deviceFromRequest(req) })
    if (out.note) await notifyNote({ ...out.note, by: null })
    return NextResponse.json(out.reminder)
  })

export const POST = mark(true)
export const DELETE = mark(false)
