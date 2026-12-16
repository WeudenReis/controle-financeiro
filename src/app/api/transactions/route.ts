import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, readBody } from '@/lib/server/http'
import { transactionInputSchema } from '@/lib/server/schemas'
import { createTransaction } from '@/lib/server/repo/transactions'
import { assertBankAccount, assertWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Cria um lançamento manual (gasto ou ganho extra).
export const POST = api(async (req, { db }) => {
  const input = await readBody(req, transactionInputSchema)
  await assertWallet(db, input.wallet_id)
  await assertBankAccount(db, input.account_id)
  const tx = await createTransaction(db, input)
  await recordChange(db, {
    action: 'criou',
    entity: 'transaction',
    entity_id: tx.id,
    summary: `${tx.type === 'despesa' ? 'Gasto' : 'Ganho'} de ${formatBRL(tx.amount)} em ${tx.category}`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(tx, { status: 201 })
})
