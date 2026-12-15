import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError } from '@/lib/server/http'
import { removeBank } from '@/lib/server/repo/banks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { itemId: string }

// Desconecta o banco. Com ?purge=1 apaga também os lançamentos importados dele;
// sem purge os lançamentos ficam e só as contas saem.
export const DELETE = api<P>(async (req, { db, params }) => {
  const purge = new URL(req.url).searchParams.get('purge') === '1'
  const result = await removeBank(db, params.itemId, purge)
  if (!result) return jsonError(404, 'Banco não encontrado.')
  await recordChange(db, {
    action: 'apagou',
    entity: 'bank',
    entity_id: params.itemId,
    summary: purge ? `Banco ${result.name} desconectado e lançamentos importados apagados` : `Banco ${result.name} desconectado`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json({ ok: true, purged: result.purged })
})
