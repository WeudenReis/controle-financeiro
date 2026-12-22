import { NextResponse } from 'next/server'
import type { TransactionPatch } from '@/types/finance'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { recordPlanDebts } from '@/lib/server/plan-debts'
import { transactionPatchSchema } from '@/lib/server/schemas'
import { deleteTransaction, getTransaction, updateTransaction } from '@/lib/server/repo/transactions'
import { assertBankAccount, assertWallet } from '@/lib/server/repo/wallets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

const CAMPOS: Array<[keyof TransactionPatch, string]> = [
  ['description', 'descrição'],
  ['amount', 'valor'],
  ['type', 'tipo'],
  ['category', 'categoria'],
  ['date', 'data'],
  ['status', 'status'],
  ['notes', 'observação'],
  ['nature', 'natureza'],
  ['is_recurring', 'recorrência'],
  ['wallet_id', 'carteira'],
  ['account_id', 'conta'],
]

// mudou um destes: o plano do mês pode reconhecer outra coisa e a dívida acompanha
const DO_PLANO: Array<keyof TransactionPatch> = ['description', 'amount', 'type', 'date', 'status', 'nature']

// Altera um lançamento. Mudar a categoria trava a categoria; mudar a natureza trava a natureza.
export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, transactionPatchSchema)
  await assertWallet(db, patch.wallet_id)
  await assertBankAccount(db, patch.account_id)
  if (patch.account_id !== undefined) {
    // o que o banco já trouxe fica na conta em que o banco registrou
    const cur = await getTransaction(db, id)
    if (cur?.external_id) return jsonError(409, 'Este lançamento já veio do banco: a conta não muda.')
  }
  const tx = await updateTransaction(db, id, patch)
  if (!tx) return jsonError(404, 'Lançamento não encontrado.')
  const campos = CAMPOS.filter(([k]) => patch[k] !== undefined).map(([, nome]) => nome)
  await recordChange(db, {
    action: 'alterou',
    entity: 'transaction',
    entity_id: tx.id,
    summary: `Lançamento "${tx.description}" alterado (${campos.join(', ')})`,
    device: deviceFromRequest(req),
  })
  if (DO_PLANO.some((k) => patch[k] !== undefined)) await recordPlanDebts(db, deviceFromRequest(req))
  return NextResponse.json(tx)
})

// Só lançamento manual se apaga; o importado vira natureza "ignorada".
export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getTransaction(db, id)
  const result = await deleteTransaction(db, id)
  if (result === 'not_found') return jsonError(404, 'Lançamento não encontrado.')
  if (result === 'imported') {
    return jsonError(409, 'Lançamento importado do banco não pode ser apagado. Marque como "ignorada" para não contar.')
  }
  if (before) {
    await recordChange(db, {
      action: 'apagou',
      entity: 'transaction',
      entity_id: id,
      summary: `Lançamento "${before.description}" de ${formatBRL(before.amount)} apagado`,
      device: deviceFromRequest(req),
    })
  }
  await recordPlanDebts(db, deviceFromRequest(req))
  return NextResponse.json({ ok: true })
})
