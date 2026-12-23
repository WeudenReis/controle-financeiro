import { NextResponse } from 'next/server'
import { shortDate } from '@/lib/client/format'
import { todayBR } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError, readBody } from '@/lib/server/http'
import { changeVault } from '@/lib/server/repo/settings'
import { getTransaction } from '@/lib/server/repo/transactions'
import { vaultSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const PUT = api(async (req, { db }) => {
  const input = await readBody(req, vaultSchema)
  const device = deviceFromRequest(req)
  if ('closed' in input) {
    // fechar de novo não recomeça a conta do que falta devolver
    const vault = await changeVault(db, (v) => ({ ...v, since: input.closed ? (v.since ?? todayBR()) : null }))
    await recordChange(db, { action: 'alterou', entity: 'settings', summary: input.closed ? 'Cofre fechado' : 'Cofre aberto', device })
    return NextResponse.json(vault)
  }
  const tx = await getTransaction(db, input.transaction_id)
  if (!tx || tx.nature !== 'investimento' || tx.type !== 'receita') return jsonError(404, 'Retirada não encontrada.')
  const vault = await changeVault(db, (v) => ({ ...v, ok: input.meant ? [...v.ok, tx.id] : v.ok.filter((id) => id !== tx.id) }))
  await recordChange(db, { action: 'alterou', entity: 'settings', summary: `Retirada de ${formatBRL(tx.amount)} em ${shortDate(tx.date)} ${input.meant ? 'era para acontecer' : 'não era para acontecer'}`, device })
  return NextResponse.json(vault)
})
