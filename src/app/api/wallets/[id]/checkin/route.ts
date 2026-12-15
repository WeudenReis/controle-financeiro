import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL, fromCents, toCents } from '@/lib/domain/money'
import { api, HttpError, idParam, readBody } from '@/lib/server/http'
import { walletCheckinSchema } from '@/lib/server/schemas'
import { checkinWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Informa o que entrou e quanto tem na carteira agora; a diferença vira gasto. Devolve { wallet, transactions }.
export const POST = api<{ id: string }>(async (req, { db, params }) => {
  const input = await readBody(req, walletCheckinSchema)
  const r = await checkinWallet(db, idParam(params), input)
  if (!r) throw new HttpError(404, 'Carteira não encontrada.')
  if (r.transactions.length > 0) {
    const total = (type: 'receita' | 'despesa') => fromCents(r.transactions.filter(t => t.type === type).reduce((s, t) => s + toCents(t.amount), 0))
    const [entrou, gastou] = [total('receita'), total('despesa')]
    const partes = [entrou > 0 ? `entraram ${formatBRL(entrou)}` : '', gastou > 0 ? `saíram ${formatBRL(gastou)}` : ''].filter(Boolean)
    await recordChange(db, { action: 'atualizou', entity: 'wallet', entity_id: r.wallet.id, summary: `Carteira ${r.wallet.name} atualizada: ${partes.join(' e ')}`, device: deviceFromRequest(req) })
  }
  return NextResponse.json(r)
})
