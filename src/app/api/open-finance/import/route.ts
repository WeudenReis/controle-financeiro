import { NextResponse } from 'next/server'
import { fetchItemTransactions, getCategoryMap, hasPluggyCredentials, mapPluggyTransaction, refreshItem } from '@/lib/pluggy'

export async function POST(req: Request) {
  if (!hasPluggyCredentials()) {
    return NextResponse.json({ error: 'Credenciais da Pluggy ausentes no .env.local.' }, { status: 501 })
  }

  const body = await req.json().catch(() => ({}))
  const itemId = String(body?.itemId || '').trim()
  if (!itemId) {
    return NextResponse.json({ error: 'itemId é obrigatório.' }, { status: 400 })
  }

  try {
    // refresh=true força a Pluggy a puxar dados frescos do banco antes de importar
    if (body?.refresh) await refreshItem(itemId)

    const [result, categories] = await Promise.all([fetchItemTransactions(itemId), getCategoryMap()])
    const transactions = result.transactions.map(tx => mapPluggyTransaction(tx, categories))
    return NextResponse.json({ transactions, item: result.item, balance: result.balance })
  } catch (e: any) {
    if (e?.needsReconnection) {
      return NextResponse.json({ error: e.message, needsReconnection: true }, { status: 409 })
    }
    return NextResponse.json({ error: e.message || 'Erro ao importar transações.' }, { status: 502 })
  }
}
