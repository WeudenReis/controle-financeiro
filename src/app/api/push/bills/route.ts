import { NextResponse } from 'next/server'
import { saveBillNotices } from '@/lib/server/bill-notices'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { billNoticesSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const PUT = api(async (req, { db }) => {
  const saved = await saveBillNotices(db, await readBody(req, billNoticesSchema))
  await recordChange(db, { action: 'atualizou', entity: 'settings', summary: saved.on ? `Aviso das contas às ${saved.time}` : 'Aviso das contas desligado', device: deviceFromRequest(req) })
  return NextResponse.json(saved)
})
