import { describe, expect, it } from 'vitest'
import type { Account, BankItem } from '@/types/finance'
import { accountsNow, isReadDue, nextRead, whenLabel } from './bank-reads'
import { makeTx } from './fixtures'
import { moneyPlaces } from './wallets'

// leitura de 15/12 às 19h20 em Brasília; a próxima é 24 h depois
const READ = '2026-12-15T22:20:28.000Z'
const NEXT = '2026-12-16T22:20:28.000Z'
const at = (iso: string) => Date.parse(iso)

const bank: BankItem = { item_id: 'bb', name: 'Banco do Brasil', connector_name: 'MeuPluggy', status: 'ok', last_sync_at: READ, read_at: READ, next_read_at: NEXT, last_error: null, invested: null, created_at: READ }
const account: Account = { id: 'a1', item_id: 'bb', external_id: 'x', bank_name: 'Banco do Brasil', name: 'Conta', type: 'BANK', subtype: null, number: null, balance: 50.1, credit_limit: null, updated_at: READ }
const deposit = (p = {}) =>
  makeTx({ description: 'Depósito', amount: 300.2, type: 'receita', date: '2026-12-16', source: 'manual', external_id: null, account_id: 'a1', created_at: '2026-12-16T15:00:00.000Z', ...p })
const balance = (txs: ReturnType<typeof deposit>[], b = bank) => accountsNow([account], [b], txs)[0].balance

describe('saldo com o que foi registrado à mão', () => {
  it('depósito soma e gasto desconta até o banco ser lido de novo', () => {
    expect(balance([deposit()])).toBe(350.3)
    expect(balance([deposit({ type: 'despesa', amount: 10 })])).toBe(40.1)
    expect(moneyPlaces({ accounts: [account], banks: [bank], wallets: [], transactions: [deposit()] }).total).toBe(350.3)
  })
  it('depois da leitura nova quem manda é o saldo do banco', () => {
    expect(balance([deposit()], { ...bank, read_at: NEXT })).toBe(50.1)
  })
  it('não conta em dobro o que o banco já trouxe, nem o antigo, o agendado ou o sem conta', () => {
    expect(balance([deposit({ external_id: 'veio' })])).toBe(50.1)
    expect(balance([deposit({ date: '2026-12-10' })])).toBe(50.1)
    expect(balance([deposit({ created_at: '2026-12-15T20:00:00.000Z' })])).toBe(50.1)
    expect(balance([deposit({ status: 'agendado' })])).toBe(50.1)
    expect(balance([deposit({ account_id: null })])).toBe(50.1)
    expect(balance([deposit()], { ...bank, read_at: null })).toBe(50.1)
  })
})

describe('hora da leitura', () => {
  it('busca dois minutos depois e desiste do ritmo curto após 6 h', () => {
    expect(isReadDue(NEXT, at('2026-12-16T22:21:00.000Z'))).toBe(false)
    expect(isReadDue(NEXT, at('2026-12-16T22:23:00.000Z'))).toBe(true)
    expect(isReadDue(NEXT, at('2026-12-17T05:00:00.000Z'))).toBe(false)
    expect(isReadDue(null, at(NEXT))).toBe(false)
  })
  it('a mais próxima que ainda vai acontecer', () => {
    const now = at('2026-12-16T16:00:00.000Z')
    expect(nextRead([{ next_read_at: '2026-12-17T00:51:00.000Z' }, { next_read_at: NEXT }, { next_read_at: READ }, { next_read_at: null }], now)).toBe(NEXT)
    expect(nextRead([], now)).toBeNull()
  })
  it('texto do dia e da hora em Brasília', () => {
    const now = at('2026-12-16T16:00:00.000Z')
    expect(whenLabel(NEXT, now)).toBe('hoje às 19h20')
    expect(whenLabel('2026-12-17T11:05:00.000Z', now)).toBe('amanhã às 8h05')
    expect(whenLabel('2026-12-20T03:00:00.000Z', now)).toBe('20/12 às 0h00')
  })
})
