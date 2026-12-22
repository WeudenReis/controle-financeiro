import { NextResponse } from 'next/server'
import { announce } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { notifyNote } from '@/lib/server/realtime'
import { snoozeReminder } from '@/lib/server/repo/reminders'
import { reminderSnoozeSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const POST = api<P>(async (req, { db, params }) => {
  const { until } = await readBody(req, reminderSnoozeSchema)
  const out = await snoozeReminder(db, idParam(params), new Date(until))
  if (!out) return jsonError(404, 'Lembrete não encontrado.')
  await announce(db)
  if (out.note) await notifyNote({ ...out.note, by: null })
  return NextResponse.json(out.reminder)
})
