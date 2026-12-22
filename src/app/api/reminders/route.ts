import { NextResponse } from 'next/server'
import { repeatText } from '@/lib/domain/reminders'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { createReminder, listReminders } from '@/lib/server/repo/reminders'
import { reminderCreateSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = api(async (_req, { db }) => NextResponse.json({ reminders: await listReminders(db) }, { headers: { 'Cache-Control': 'no-store' } }))

export const POST = api(async (req, { db }) => {
  const r = await createReminder(db, await readBody(req, reminderCreateSchema))
  const repeat = repeatText(r)
  await recordChange(db, { action: 'criou', entity: 'reminder', entity_id: r.id, summary: `Lembrete ${r.text}${repeat ? ` (${repeat.toLowerCase()})` : ''} criado`, device: deviceFromRequest(req) })
  return NextResponse.json(r, { status: 201 })
})
