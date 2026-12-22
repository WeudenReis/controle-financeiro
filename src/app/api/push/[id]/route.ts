import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError } from '@/lib/server/http'
import { removeDevice } from '@/lib/server/push'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Desligar outro aparelho, pela lista de Ajustes.
export const DELETE = api<{ id: string }>(async (req, { db, params }) => {
  const gone = await removeDevice(db, { id: idParam(params) })
  if (!gone) return jsonError(404, 'Aparelho não encontrado.')
  await recordChange(db, { action: 'desligou', entity: 'settings', summary: `Notificações desligadas no ${gone.name}`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
