import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { settingsSchema } from '@/lib/server/schemas'
import { saveSettings } from '@/lib/server/repo/settings'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const PUT = api(async (req, { db }) => {
  const input = await readBody(req, settingsSchema)
  const saved = await saveSettings(db, input)
  await recordChange(db, { action: 'alterou', entity: 'settings', summary: 'Configurações atualizadas', device: deviceFromRequest(req) })
  return NextResponse.json(saved)
})
