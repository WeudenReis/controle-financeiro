import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Snapshot, Transaction, Wallet } from '@/types/finance'
import { createTestDb, setDbForTests } from '@/lib/server/db/client'
import { POST as criar } from './route'
import { DELETE as apagar, PATCH as alterar } from './[id]/route'
import { POST as conferir } from './[id]/checkin/route'
import { POST as lancar } from '../transactions/route'
import { PATCH as editar } from '../transactions/[id]/route'
import { GET as snapshot } from '../snapshot/route'

const none = { params: Promise.resolve({}) }
const com = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const snap = async () => (await (await snapshot(req('GET', '/api/snapshot'), none)).json()) as Snapshot
const saldo = async (id: string) => (await snap()).wallets.find(w => w.id === id)?.balance
const tx = (over: object) => ({ description: 'Teste', amount: 10, type: 'despesa', category: 'Alimentação', date: '2026-12-10', ...over })

beforeAll(async () => {
  vi.stubEnv('APP_PASSWORD', '')
  setDbForTests(await createTestDb())
})
afterAll(() => {
  setDbForTests(null)
  vi.unstubAllEnvs()
})

describe('carteira fora do banco', () => {
  let id = ''
  it('comissão soma, gasto desconta, agendado ainda não mexe, e corrigir o saldo vale a partir de agora', async () => {
    const r = await criar(req('POST', '/api/wallets', { name: 'Caju', balance: 100 }), none)
    expect(r.status).toBe(201)
    id = ((await r.json()) as Wallet).id
    expect(await saldo(id)).toBe(100)
    await lancar(req('POST', '/api/transactions', tx({ type: 'receita', amount: 240.5, category: 'Comissão', wallet_id: id })), none)
    const gasto = (await (await lancar(req('POST', '/api/transactions', tx({ amount: 50, wallet_id: id })), none)).json()) as Transaction
    await lancar(req('POST', '/api/transactions', tx({ amount: 30, wallet_id: id, status: 'agendado' })), none)
    await lancar(req('POST', '/api/transactions', tx({ amount: 999 })), none)
    expect(await saldo(id)).toBe(290.5)
    expect((await (await alterar(req('PATCH', `/api/wallets/${id}`, { balance: 300 }), com(id))).json()) as Wallet).toMatchObject({ name: 'Caju', balance: 300 })
    // tirar o gasto da carteira devolve o valor a ela
    await editar(req('PATCH', `/api/transactions/${gasto.id}`, { wallet_id: null }), com(gasto.id))
    expect(await saldo(id)).toBe(350)
  })
  it('informar o saldo registra o que foi gasto sem anotar; saldo igual não registra nada', async () => {
    const check = async (body: object) => (await (await conferir(req('POST', `/api/wallets/${id}/checkin`, body), com(id))).json()) as { wallet: Wallet; transactions: Transaction[] }
    const a = await check({ balance: 104.7, category: 'Alimentação' })
    expect(a.transactions[0]).toMatchObject({ type: 'despesa', amount: 245.3, category: 'Alimentação', description: 'Gastos no Caju', wallet_id: id })
    expect(a.wallet.balance).toBe(104.7)
    const n = (await snap()).transactions.length
    expect((await check({ balance: 104.7 })).transactions).toEqual([])
    expect((await snap()).transactions.length).toBe(n)
    expect((await check({ balance: 120 })).transactions[0]).toMatchObject({ type: 'receita', amount: 15.3 })
    // dois aparelhos ao mesmo tempo: a diferença entra uma vez só
    const dois = await Promise.all([check({ balance: 80 }), check({ balance: 80 })])
    expect(dois.filter(d => d.transactions.length > 0).length).toBe(1)
    expect(await saldo(id)).toBe(80)
  })
  it('carteira que não existe é recusada; apagar mantém os lançamentos', async () => {
    const r = await lancar(req('POST', '/api/transactions', tx({ wallet_id: '00000000-0000-4000-8000-000000000000' })), none)
    expect(r.status).toBe(400)
    const antes = (await snap()).transactions.length
    expect((await apagar(req('DELETE', `/api/wallets/${id}`), com(id))).status).toBe(200)
    const s = await snap()
    expect(s.wallets).toEqual([])
    expect(s.transactions.length).toBe(antes)
    expect(s.transactions.every(t => t.wallet_id === null)).toBe(true)
  })

  it('carteira criada só com a sobra: informar as entradas acerta ganho e gasto do mês sem mudar o saldo', async () => {
    const w = (await (await criar(req('POST', '/api/wallets', { name: 'Caju 2', balance: 19.78 }), none)).json()) as Wallet
    const body = { balance: 19.78, category: 'Alimentação', received: [{ amount: 240, date: '2026-12-04' }, { amount: 225.5, date: '2026-12-11' }], income: { description: 'Comissão Caju', category: 'Comissão' } }
    const r = (await (await conferir(req('POST', `/api/wallets/${w.id}/checkin`, body), com(w.id))).json()) as { wallet: Wallet; transactions: Transaction[] }
    expect(r.wallet.balance).toBe(19.78)
    expect(r.transactions.map(t => [t.type, t.amount, t.category])).toEqual([['receita', 240, 'Comissão'], ['receita', 225.5, 'Comissão'], ['despesa', 445.72, 'Alimentação']])
    // semana seguinte: entrou mais 260 e tem 100
    const s2 = (await (await conferir(req('POST', `/api/wallets/${w.id}/checkin`, { balance: 100, received: [{ amount: 260, date: '2026-12-15' }] }), com(w.id))).json()) as { wallet: Wallet; transactions: Transaction[] }
    expect(s2.transactions.map(t => t.amount)).toEqual([260, 179.78])
    expect(s2.wallet.balance).toBe(100)
  })

  it('o gasto pode ser dividido em categorias; o resto fica na principal e a divisão não passa do total', async () => {
    const w = (await (await criar(req('POST', '/api/wallets', { name: 'Caju 3', balance: 300 }), none)).json()) as Wallet
    const url = `/api/wallets/${w.id}/checkin`
    const demais = await conferir(req('POST', url, { balance: 100, category: 'Alimentação', split: [{ category: 'Transporte', amount: 250 }] }), com(w.id))
    expect(demais.status).toBe(400)
    expect(await saldo(w.id)).toBe(300)
    const r = (await (await conferir(req('POST', url, { balance: 100, category: 'Alimentação', split: [{ category: 'Transporte', amount: 80.5 }, { category: 'Mercado', amount: 30 }] }), com(w.id))).json()) as { wallet: Wallet; transactions: Transaction[] }
    expect(r.transactions.map(t => [t.category, t.amount])).toEqual([['Transporte', 80.5], ['Mercado', 30], ['Alimentação', 89.5]])
    expect(r.wallet.balance).toBe(100)
  })
})
