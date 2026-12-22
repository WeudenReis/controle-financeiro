import { NextResponse } from 'next/server'
import type { PushInfo } from '@/types/finance'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError, readBody } from '@/lib/server/http'
import { getBillNotices } from '@/lib/server/bill-notices'
import { getDevices, removeDevice, saveDevice } from '@/lib/server/push'
import { pushDeviceSchema, pushEndpointSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = api(async (_req, { db }) => {
  const [devices, bills] = await Promise.all([getDevices(db), getBillNotices(db)])
  return NextResponse.json({ ...devices, bills } satisfies PushInfo, { headers: { 'Cache-Control': 'no-store' } })
})

// O aparelho que chama passa a receber notificação. Repetir a chamada só atualiza o endereço dele.
export const POST = api(async (req, { db }) => {
  const input = await readBody(req, pushDeviceSchema)
  const name = deviceFromRequest(req) ?? 'Aparelho'
  const { device, fresh } = await saveDevice(db, input, name)
  if (fresh) await recordChange(db, { action: 'ligou', entity: 'settings', summary: `Notificações ligadas no ${name}`, device: name })
  return NextResponse.json(device, { status: fresh ? 201 : 200 })
})

export const DELETE = api(async (req, { db }) => {
  const gone = await removeDevice(db, await readBody(req, pushEndpointSchema))
  if (!gone) return jsonError(404, 'Aparelho não encontrado.')
  await recordChange(db, { action: 'desligou', entity: 'settings', summary: `Notificações desligadas no ${gone.name}`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
