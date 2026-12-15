import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, readBody } from '@/lib/server/http'
import { walletInputSchema } from '@/lib/server/schemas'
import { createWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Cria uma carteira fora do banco (Caju, dinheiro em mão) com o saldo de agora.
export const POST = api(async (req, { db }) => {
  const wallet = await createWallet(db, await readBody(req, walletInputSchema))
  await recordChange(db, { action: 'criou', entity: 'wallet', entity_id: wallet.id, summary: `Carteira ${wallet.name} criada com ${formatBRL(wallet.balance)}`, device: deviceFromRequest(req) })
  return NextResponse.json(wallet, { status: 201 })
})
