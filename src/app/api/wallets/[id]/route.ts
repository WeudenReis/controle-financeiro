import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, HttpError, idParam, readBody } from '@/lib/server/http'
import { walletPatchSchema } from '@/lib/server/schemas'
import { deleteWallet, updateWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Muda o nome ou corrige o saldo de agora.
export const PATCH = api<{ id: string }>(async (req, { db, params }) => {
  const patch = await readBody(req, walletPatchSchema)
  const wallet = await updateWallet(db, idParam(params), patch)
  if (!wallet) throw new HttpError(404, 'Carteira não encontrada.')
  const summary = patch.balance !== undefined ? `Saldo da carteira ${wallet.name} corrigido para ${formatBRL(wallet.balance)}` : `Carteira renomeada para ${wallet.name}`
  await recordChange(db, { action: 'alterou', entity: 'wallet', entity_id: wallet.id, summary, device: deviceFromRequest(req) })
  return NextResponse.json(wallet)
})

// Apaga a carteira; os lançamentos feitos nela continuam.
export const DELETE = api<{ id: string }>(async (req, { db, params }) => {
  const id = idParam(params)
  const name = await deleteWallet(db, id)
  if (!name) throw new HttpError(404, 'Carteira não encontrada.')
  await recordChange(db, { action: 'apagou', entity: 'wallet', entity_id: id, summary: `Carteira ${name} apagada`, device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
