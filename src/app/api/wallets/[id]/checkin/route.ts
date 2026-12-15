import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, HttpError, idParam, readBody } from '@/lib/server/http'
import { walletCheckinSchema } from '@/lib/server/schemas'
import { checkinWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// { balance, category? }: informa quanto tem na carteira agora e registra a diferença como gasto
// (ou entrada). Devolve { wallet, transaction }.
export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const { balance, category } = await readBody(req, walletCheckinSchema)
  const r = await checkinWallet(db, idParam(params), balance, category)
  if (!r) throw new HttpError(404, 'Carteira não encontrada.')
  if (r.transaction) {
    const { type, amount } = r.transaction
    await recordChange(db, {
      action: 'criou',
      entity: 'transaction',
      entity_id: r.transaction.id,
      summary: `${type === 'despesa' ? 'Gasto' : 'Ganho'} de ${formatBRL(amount)} na carteira ${r.wallet.name}, pela diferença do saldo`,
      device: deviceFromRequest(req),
    })
  }
  return NextResponse.json(r)
})
