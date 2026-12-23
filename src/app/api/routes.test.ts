import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ActivityEntry, Board, Debt, Goal, PlanItem, Snapshot, Transaction } from '@/types/finance'
import { createTestDb, setDbForTests, type Db } from '@/lib/server/db/client'
import { getRev } from '@/lib/server/changes'
import { todayBR } from '@/lib/domain/dates'
import { listActivity } from '@/lib/server/repo/activity'
import { payDebtsFromPlan } from '@/lib/server/repo/plan'

import { POST as gatePOST } from './gate/route'
import { POST as logoutPOST } from './gate/logout/route'
import { GET as snapshotGET } from './snapshot/route'
import { GET as revGET } from './rev/route'
import { GET as activityGET } from './activity/route'
import { POST as txPOST } from './transactions/route'
import { PATCH as txPATCH, DELETE as txDELETE } from './transactions/[id]/route'
import { POST as categorizePOST } from './transactions/[id]/categorize/route'
import { POST as catPOST } from './categories/route'
import { PATCH as catPATCH, DELETE as catDELETE } from './categories/[id]/route'
import { PUT as budgetPUT } from './budgets/route'
import { PUT as settingsPUT } from './settings/route'
import { PUT as vaultPUT } from './vault/route'
import { PUT as recPUT } from './recurrences/route'
import { POST as debtPOST } from './debts/route'
import { PATCH as debtPATCH, DELETE as debtDELETE } from './debts/[id]/route'
import { POST as payPOST } from './debts/[id]/payments/route'
import { DELETE as payDELETE } from './debts/[id]/payments/[pid]/route'
import { POST as planPOST } from './plan/items/route'
import { PATCH as planPATCH, DELETE as planDELETE } from './plan/items/[id]/route'
import { PUT as markPUT } from './plan/marks/route'
import { PUT as linkPUT } from './plan/links/route'
import { POST as goalPOST } from './goals/route'
import { PATCH as goalPATCH, DELETE as goalDELETE } from './goals/[id]/route'
import { POST as contribPOST } from './goals/[id]/contributions/route'
import { DELETE as contribDELETE } from './goals/[id]/contributions/[cid]/route'
import { POST as boardPOST } from './boards/route'
import { PATCH as boardPATCH, DELETE as boardDELETE } from './boards/[id]/route'
import { POST as colPOST } from './boards/[id]/columns/route'
import { PATCH as colPATCH, DELETE as colDELETE } from './board-columns/[id]/route'
import { POST as cardPOST } from './board-cards/route'
import { PATCH as cardPATCH, DELETE as cardDELETE } from './board-cards/[id]/route'

let db: Db
beforeAll(async () => {
  db = await createTestDb()
  setDbForTests(db)
})
afterAll(() => setDbForTests(null))
afterEach(() => vi.unstubAllEnvs())

const H = 'http://localhost:3001'
const none = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const withId = (id: string) => ({ params: Promise.resolve({ id }) })

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${H}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
async function json<T>(r: Response): Promise<T> {
  return (await r.json()) as T
}
async function lastSummary(): Promise<ActivityEntry> {
  return (await listActivity(db, { limit: 1 })).entries[0]
}
// executa e confere que o rev subiu exatamente 1
async function oneBump<T>(fn: () => Promise<T>): Promise<T> {
  const before = await getRev(db)
  const out = await fn()
  expect(await getRev(db)).toBe(before + 1)
  return out
}

describe('leitura', () => {
  it('GET /api/snapshot e /api/rev não mexem no rev', async () => {
    const before = await getRev(db)
    const s = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(s.categories.length).toBeGreaterThan(10)
    expect(s.boards).toHaveLength(1)
    const r = await revGET(req('GET', '/api/rev'), none)
    expect(await json<{ rev: number }>(r)).toMatchObject({ rev: before })
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(await getRev(db)).toBe(before)
  })
})

describe('lançamentos', () => {
  it('cria (201), altera, categoriza e apaga, cada operação com 1 rev e a frase certa', async () => {
    const created = await oneBump(() => txPOST(req('POST', '/api/transactions', { description: 'Padaria Boa', amount: 42.9, type: 'despesa', category: 'Mercado', date: '2026-12-14' }), none))
    expect(created.status).toBe(201)
    const tx = await json<Transaction>(created)
    expect(tx).toMatchObject({ amount: 42.9, source: 'manual', nature: 'comum', status: 'pago' })
    const a = await lastSummary()
    expect(a.summary).toBe('Gasto de R$ 42,90 em Mercado')
    expect(a.device).toBe('iPhone')
    expect(a.entity).toBe('transaction')

    await oneBump(() => txPOST(req('POST', '/api/transactions', { description: 'Bico', amount: 300, type: 'receita', category: 'Renda extra', date: '2026-12-14' }), none))
    expect((await lastSummary()).summary).toBe('Ganho de R$ 300,00 em Renda extra')

    const patched = await oneBump(() => txPATCH(req('PATCH', `/api/transactions/${tx.id}`, { category: 'Transporte', amount: 10 }), withId(tx.id)))
    const p = await json<Transaction>(patched)
    expect(p).toMatchObject({ category: 'Transporte', category_locked: true, nature_locked: false, amount: 10 })
    expect((await lastSummary()).summary).toBe('Lançamento "Padaria Boa" alterado (valor, categoria)')

    const n = await json<Transaction>(await txPATCH(req('PATCH', `/api/transactions/${tx.id}`, { nature: 'ignorada' }), withId(tx.id)))
    expect(n.nature_locked).toBe(true)

    const cat = await oneBump(() => categorizePOST(req('POST', `/api/transactions/${tx.id}/categorize`, { category: 'Saúde', apply_to_similar: true }), withId(tx.id)))
    expect(await json<{ updated: number }>(cat)).toEqual({ updated: 1 })
    expect((await lastSummary()).summary).toBe('Categoria de 1 lançamento alterada para Saúde')

    const del = await oneBump(() => txDELETE(req('DELETE', `/api/transactions/${tx.id}`), withId(tx.id)))
    expect(del.status).toBe(200)
    expect((await lastSummary()).summary).toBe('Lançamento "Padaria Boa" de R$ 10,00 apagado')
    expect((await txDELETE(req('DELETE', `/api/transactions/${tx.id}`), withId(tx.id))).status).toBe(404)
  })

  it('importado não se apaga (409) e não sobe o rev', async () => {
    const { transactions } = await import('@/lib/server/db/schema')
    const [imp] = await db
      .insert(transactions)
      .values({ description: 'PIX', amount_cents: 500, type: 'despesa', category: 'Outros', date: '2026-12-01', source: 'pluggy', external_id: 'rota-1' })
      .returning()
    const before = await getRev(db)
    const r = await txDELETE(req('DELETE', `/api/transactions/${imp.id}`), withId(imp.id))
    expect(r.status).toBe(409)
    expect((await json<{ error: string }>(r)).error).toMatch(/ignorada/)
    expect(await getRev(db)).toBe(before)
  })

  it('conta do banco: aceita conta, recusa cartão, conta com carteira e mudar a do que já veio do banco', async () => {
    const { accounts, transactions } = await import('@/lib/server/db/schema')
    const base = { item_id: 'i', bank_name: 'Banco', name: 'Conta' }
    const [conta] = await db.insert(accounts).values({ ...base, external_id: 'rota-conta', type: 'BANK' }).returning()
    const [cartao] = await db.insert(accounts).values({ ...base, external_id: 'rota-cartao', type: 'CREDIT' }).returning()
    const input = { description: 'Depósito', amount: 10, type: 'receita', category: 'Salário', date: '2026-12-16' }
    const post = (extra: object) => txPOST(req('POST', '/api/transactions', { ...input, ...extra }), none)
    const r = await post({ account_id: conta.id })
    expect(r.status).toBe(201)
    const tx = await json<Transaction>(r)
    expect(tx.account_id).toBe(conta.id)
    expect((await post({ account_id: cartao.id })).status).toBe(400)
    expect((await post({ account_id: '00000000-0000-4000-8000-000000000000' })).status).toBe(400)
    expect((await post({ account_id: conta.id, wallet_id: conta.id })).status).toBe(400)

    expect((await json<Transaction>(await txPATCH(req('PATCH', `/api/transactions/${tx.id}`, { account_id: null }), withId(tx.id)))).account_id).toBeNull()
    await db.update(transactions).set({ external_id: 'rota-veio', account_id: conta.id }).where(eq(transactions.id, tx.id))
    expect((await txPATCH(req('PATCH', `/api/transactions/${tx.id}`, { account_id: null }), withId(tx.id))).status).toBe(409)
  })

  it('validação: erros 400 em português, id ruim 404, corpo vazio 400', async () => {
    const bad = await txPOST(req('POST', '/api/transactions', { description: '', amount: -5, type: 'x', category: 'A', date: '2026-02-31' }), none)
    expect(bad.status).toBe(400)
    expect((await json<{ error: string }>(bad)).error).toMatch(/Dados inválidos/)
    const notJson = await txPOST(new Request(`${H}/api/transactions`, { method: 'POST', body: 'xx' }), none)
    expect(notJson.status).toBe(400)
    expect((await txPATCH(req('PATCH', '/api/transactions/abc', { notes: 'x' }), withId('abc'))).status).toBe(404)
    const empty = await txPATCH(req('PATCH', '/api/transactions/00000000-0000-4000-8000-000000000000', {}), withId('00000000-0000-4000-8000-000000000000'))
    expect(empty.status).toBe(400)
    expect((await txPATCH(req('PATCH', '/api/transactions/00000000-0000-4000-8000-000000000000', { notes: 'x' }), withId('00000000-0000-4000-8000-000000000000'))).status).toBe(404)
  })

  it('Origin de outro site é recusado (403) em toda rota que altera', async () => {
    const evil = { origin: 'https://evil.example' }
    const before = await getRev(db)
    const calls: Array<Promise<Response>> = [
      txPOST(req('POST', '/api/transactions', { description: 'x', amount: 1, type: 'despesa', category: 'A', date: '2026-12-01' }, evil), none),
      catPOST(req('POST', '/api/categories', { name: 'X', type: 'despesa' }, evil), none),
      budgetPUT(req('PUT', '/api/budgets', { category: 'X', limit: 1 }, evil), none),
      settingsPUT(req('PUT', '/api/settings', { full_name: 'x', monthly_income: 1 }, evil), none),
      recPUT(req('PUT', '/api/recurrences', { key: 'X', decision: 'sim' }, evil), none),
      vaultPUT(req('PUT', '/api/vault', { closed: true }, evil), none),
      goalPOST(req('POST', '/api/goals', { name: 'X', target: 1 }, evil), none),
      boardPOST(req('POST', '/api/boards', { name: 'X' }, evil), none),
      cardPOST(req('POST', '/api/board-cards', {}, evil), none),
      gatePOST(req('POST', '/api/gate', { password: 'x' }, evil), none),
      logoutPOST(req('POST', '/api/gate/logout', undefined, evil), none),
      txDELETE(req('DELETE', '/api/transactions/x', undefined, evil), withId('x')),
    ]
    for (const r of await Promise.all(calls)) expect(r.status).toBe(403)
    expect(await getRev(db)).toBe(before)
    // mesma origem passa; sem Origin passa
    const ok = await catPOST(req('POST', '/api/categories', { name: 'Mesma origem', type: 'despesa' }, { origin: H }), none)
    expect(ok.status).toBe(201)
    // GET com Origin de fora não é bloqueado
    expect((await revGET(req('GET', '/api/rev', undefined, evil), none)).status).toBe(200)
  })
})

describe('categorias, orçamento, configurações, recorrência', () => {
  it('categorias: criar, duplicada 409, renomear, apagar', async () => {
    const c = await oneBump(() => catPOST(req('POST', '/api/categories', { name: 'Pets', type: 'despesa', icon: 'PawPrint' }), none))
    const cat = await json<{ id: string; icon: string }>(c)
    expect(cat.icon).toBe('PawPrint')
    expect((await lastSummary()).summary).toBe('Categoria Pets criada')
    expect((await catPOST(req('POST', '/api/categories', { name: 'Pets', type: 'despesa' }), none)).status).toBe(409)
    expect((await catPOST(req('POST', '/api/categories', { name: 'Z', type: 'despesa', icon: '🐶' }), none)).status).toBe(400)
    await oneBump(() => catPATCH(req('PATCH', `/api/categories/${cat.id}`, { name: 'Bichos' }), withId(cat.id)))
    expect((await lastSummary()).summary).toBe('Categoria Pets renomeada para Bichos')
    await oneBump(() => catDELETE(req('DELETE', `/api/categories/${cat.id}`), withId(cat.id)))
    expect((await lastSummary()).summary).toBe('Categoria Bichos apagada')
    expect((await catDELETE(req('DELETE', `/api/categories/${cat.id}`), withId(cat.id))).status).toBe(404)
  })

  it('orçamento: define e limite 0 apaga', async () => {
    const r = await oneBump(() => budgetPUT(req('PUT', '/api/budgets', { category: 'Mercado', limit: 800 }), none))
    expect(await json(r)).toEqual({ category: 'Mercado', limit: 800 })
    expect((await lastSummary()).summary).toBe('Orçamento de Mercado definido em R$ 800,00')
    await oneBump(() => budgetPUT(req('PUT', '/api/budgets', { category: 'Mercado', limit: 0 }), none))
    expect((await lastSummary()).summary).toBe('Orçamento de Mercado removido')
    const s = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(s.budgets.find(b => b.category === 'Mercado')).toBeUndefined()
  })

  it('configurações e recorrência (null apaga)', async () => {
    const s = await oneBump(() => settingsPUT(req('PUT', '/api/settings', { full_name: 'Weuden', monthly_income: 6000 }), none))
    expect(await json(s)).toEqual({ full_name: 'Weuden', monthly_income: 6000 })
    expect((await settingsPUT(req('PUT', '/api/settings', { full_name: 'x', monthly_income: -1 }), none)).status).toBe(400)
    await oneBump(() => recPUT(req('PUT', '/api/recurrences', { key: 'NETFLIX', decision: 'sim', label: 'Netflix' }), none))
    expect((await lastSummary()).summary).toBe('Netflix marcado como gasto recorrente')
    let snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.recurrence_overrides).toEqual([{ key: 'NETFLIX', decision: 'sim', label: 'Netflix' }])
    const del = await oneBump(() => recPUT(req('PUT', '/api/recurrences', { key: 'NETFLIX', decision: null }), none))
    expect(del.status).toBe(200)
    snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.recurrence_overrides).toEqual([])
  })
})

describe('cofre', () => {
  const put = (body: unknown) => vaultPUT(req('PUT', '/api/vault', body), none)
  const criar = async (over: Record<string, unknown>) => (await json<Transaction>(await txPOST(req('POST', '/api/transactions', { description: 'Resgate RDB', amount: 80, type: 'receita', category: 'Outros', date: todayBR(), ...over }), none))).id

  it('fecha hoje, não recomeça ao fechar de novo e abre', async () => {
    expect(await json(await oneBump(() => put({ closed: true })))).toEqual({ since: todayBR(), ok: [] })
    expect((await lastSummary()).summary).toBe('Cofre fechado')
    await db.execute(sql`update poupi.settings set value = '{"since":"2026-01-05","ok":[]}' where key = 'vault'`)
    expect(await json(await put({ closed: true }))).toMatchObject({ since: '2026-01-05' })
    const snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.vault.since).toBe('2026-01-05')
    expect(await json(await put({ closed: false }))).toMatchObject({ since: null })
  })

  it('marca e desmarca a retirada, só se for mesmo uma retirada da caixinha', async () => {
    const [a, b] = [await criar({}), await criar({ amount: 30 })]
    expect((await put({ transaction_id: a, meant: true })).status).toBe(404)
    for (const id of [a, b]) await txPATCH(req('PATCH', `/api/transactions/${id}`, { nature: 'investimento' }), withId(id))
    await oneBump(() => put({ transaction_id: a, meant: true }))
    // dois toques ao mesmo tempo não se apagam
    await Promise.all([put({ transaction_id: b, meant: true }), put({ transaction_id: a, meant: true })])
    const v = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect([...v.vault.ok].sort()).toEqual([a, b].sort())
    expect(await json(await put({ transaction_id: a, meant: false }))).toMatchObject({ ok: [b] })
    for (const ruim of [{}, { closed: 'sim' }, { transaction_id: 'x', meant: true }, { transaction_id: a }]) expect((await put(ruim)).status).toBe(400)
    for (const id of [a, b]) await txDELETE(req('DELETE', `/api/transactions/${id}`), withId(id))
  })
})

describe('dívidas', () => {
  it('cria, paga, apaga pagamento, edita e apaga; tudo avisa e fica na atividade', async () => {
    const d = await json<Debt>(await oneBump(() => debtPOST(req('POST', '/api/debts', { name: 'Ana', total: 1000.5, monthly: 200, note: 'Curso' }), none)))
    expect(d).toMatchObject({ name: 'Ana', total: 1000.5, monthly: 200, note: 'Curso', payments: [] })
    const pay = (body: unknown, id = d.id) => payPOST(req('POST', `/api/debts/${id}/payments`, body), withId(id))
    const p1 = await json<{ id: string }>(await oneBump(() => pay({ amount: 70, date: '2026-09-06' })))
    expect((await lastSummary()).summary).toBe('Pagamento de R$ 70,00 na dívida Ana')
    await oneBump(() => pay({ amount: 34.45, date: '2026-11-12' }))
    for (const amount of [0, -5]) expect((await pay({ amount })).status).toBe(400)
    expect((await pay({ amount: 5 }, '00000000-0000-4000-8000-000000000000')).status).toBe(404)
    expect((await debtPOST(req('POST', '/api/debts', { name: '', total: 10 }), none)).status).toBe(400)

    const cut = (did: string) => payDELETE(req('DELETE', `/api/debts/${did}/payments/${p1.id}`), { params: Promise.resolve({ id: did, pid: p1.id }) })
    await oneBump(() => cut(d.id))
    expect((await cut(d.id)).status).toBe(404)
    const edited = await json<Debt>(await oneBump(() => debtPATCH(req('PATCH', `/api/debts/${d.id}`, { monthly: null }), withId(d.id))))
    expect(edited).toMatchObject({ total: 1000.5, monthly: null, note: 'Curso' })
    const snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.debts.find(x => x.id === d.id)?.payments.map(p => p.amount)).toEqual([34.45])
    await oneBump(() => debtDELETE(req('DELETE', `/api/debts/${d.id}`), withId(d.id)))
    expect((await debtDELETE(req('DELETE', `/api/debts/${d.id}`), withId(d.id))).status).toBe(404)
  })
})

describe('plano do mês', () => {
  const today = todayBR()
  const month = today.slice(0, 7)
  const ghost = '00000000-0000-4000-8000-000000000000'
  const snapshot = async () => json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
  const pix = async (description: string, amount: number) => json<Transaction>(await txPOST(req('POST', '/api/transactions', { description, amount, type: 'despesa', category: 'Outros', date: today }), none))

  it('cria, edita, marca, desmarca e apaga; recusa o que não faz sentido', async () => {
    const item = await json<PlanItem>(await oneBump(() => planPOST(req('POST', '/api/plan/items', { kind: 'conta', name: 'Curso', amount: 480.5, moment: 'salario' }), none)))
    expect(item).toMatchObject({ amount: 480.5, match: [], match_amount: null, varies: false, from_month: month, until_month: null, debt_id: null })
    expect((await lastSummary()).summary).toBe('Curso entrou no plano do mês')
    const bad = [{ kind: 'conta', name: 'X', amount: 0, moment: 'salario' }, { kind: 'conta', name: 'X', amount: 1, moment: 'outro' }, { kind: 'conta', name: 'X', amount: 1, moment: 'salario', until_month: '2027-13' }, { kind: 'conta', name: 'X', amount: 1, moment: 'salario', debt_id: ghost }]
    for (const b of bad) expect((await planPOST(req('POST', '/api/plan/items', b), none)).status).toBe(400)

    const edited = await json<PlanItem>(await oneBump(() => planPATCH(req('PATCH', `/api/plan/items/${item.id}`, { amount: 500, match_amount: 900.5, until_month: '2099-01' }), withId(item.id))))
    expect(edited).toMatchObject({ name: 'Curso', amount: 500, match_amount: 900.5, until_month: '2099-01' })
    expect((await planPATCH(req('PATCH', `/api/plan/items/${ghost}`, { amount: 5 }), withId(ghost))).status).toBe(404)

    const mark = (body: object) => markPUT(req('PUT', '/api/plan/marks', { item_id: item.id, month, ...body }), none)
    await oneBump(() => mark({ state: 'pago', amount: 480, date: today }))
    await oneBump(() => mark({ state: 'pulado' }))
    expect((await snapshot()).plan.marks).toEqual([{ item_id: item.id, month, state: 'pulado', amount: null, date: null }])
    await oneBump(() => mark({ state: null }))
    expect((await snapshot()).plan.marks).toEqual([])
    expect((await mark({ state: 'talvez' })).status).toBe(400)
    await oneBump(() => planDELETE(req('DELETE', `/api/plan/items/${item.id}`), withId(item.id)))
    expect((await planDELETE(req('DELETE', `/api/plan/items/${item.id}`), withId(item.id))).status).toBe(404)
  })

  it('ligar ao extrato ensina o nome, abate a dívida uma vez só e desligar desfaz', async () => {
    const debt = await json<Debt>(await debtPOST(req('POST', '/api/debts', { name: 'Bia', total: 500 }), none))
    const item = await json<PlanItem>(await planPOST(req('POST', '/api/plan/items', { kind: 'conta', name: 'Bia', amount: 200, moment: 'comissao', debt_id: debt.id }), none))
    const paid = async () => (await snapshot()).debts.find((d) => d.id === debt.id)!.payments
    // já tinha anotado na mão: o lançamento só se amarra a ele
    await payPOST(req('POST', `/api/debts/${debt.id}/payments`, { amount: 150, date: today }), withId(debt.id))
    const a = await pix('Pix para Beatriz Lima Rocha', 150)
    const link = (transaction_id: string, item_id: string | null) => linkPUT(req('PUT', '/api/plan/links', { transaction_id, item_id, month: item_id ? month : null }), none)
    await json(await link(a.id, item.id))
    expect((await paid()).map((p) => [p.amount, p.transaction_id])).toEqual([[150, a.id]])
    expect((await snapshot()).plan.items.find((i) => i.id === item.id)?.match).toEqual(['BEATRIZ LIMA ROCHA'])

    // agora reconhece sozinho; rodar de novo não paga duas vezes
    const b = await pix('Pix para Beatriz Lima Ro', 100)
    expect(await payDebtsFromPlan(db)).toEqual([{ debt_id: debt.id, name: 'Bia', amount: 100, change: 'pago' }])
    expect(await payDebtsFromPlan(db)).toEqual([])
    expect((await paid()).map((p) => p.amount).sort()).toEqual([100, 150])

    // apagar o pagamento na dívida não deixa o mesmo Pix voltar
    const second = (await paid()).find((p) => p.transaction_id === b.id)!
    await payDELETE(req('DELETE', `/api/debts/${debt.id}/payments/${second.id}`), { params: Promise.resolve({ id: debt.id, pid: second.id }) })
    expect(await payDebtsFromPlan(db)).toEqual([])
    // desligar solta o que foi anotado na mão (fica na dívida) e desaprende o nome
    await json(await link(a.id, null))
    expect((await paid()).map((p) => [p.amount, p.transaction_id])).toEqual([[150, null]])
    expect((await snapshot()).plan.items.find((i) => i.id === item.id)?.match).toEqual([])

    expect((await link(ghost, item.id)).status).toBe(404)
    expect((await link(a.id, ghost)).status).toBe(404)
    const ganho = await json<Transaction>(await txPOST(req('POST', '/api/transactions', { description: 'Venda', amount: 200, type: 'receita', category: 'Outros', date: today }), none))
    expect((await link(ganho.id, item.id)).status).toBe(400)
  })

  it('nunca abate mais do que falta na dívida', async () => {
    const debt = await json<Debt>(await debtPOST(req('POST', '/api/debts', { name: 'Leo', total: 120 }), none))
    await planPOST(req('POST', '/api/plan/items', { kind: 'conta', name: 'Leo', amount: 120, moment: 'comissao', debt_id: debt.id, match: ['LEONARDO PIRES DIAS'] }), none)
    await pix('Pix para Leonardo Pires Dias', 125)
    expect(await payDebtsFromPlan(db)).toEqual([{ debt_id: debt.id, name: 'Leo', amount: 120, change: 'pago' }])
  })
})

describe('metas', () => {
  it('cria, aporta, retira, apaga aporte e apaga meta', async () => {
    const g = await json<Goal>(await oneBump(() => goalPOST(req('POST', '/api/goals', { name: 'Carro novo', target: 60000, icon: 'Car' }), none)))
    expect((await lastSummary()).summary).toBe('Meta Carro novo criada')
    const c1 = await json<{ id: string; amount: number }>(await oneBump(() => contribPOST(req('POST', `/api/goals/${g.id}/contributions`, { amount: 1500 }), withId(g.id))))
    expect((await lastSummary()).summary).toBe('Aporte de R$ 1.500,00 na meta Carro novo')
    await oneBump(() => contribPOST(req('POST', `/api/goals/${g.id}/contributions`, { amount: -200, date: '2026-12-02' }), withId(g.id)))
    expect((await lastSummary()).summary).toBe('Retirada de R$ 200,00 da meta Carro novo')
    expect((await contribPOST(req('POST', `/api/goals/${g.id}/contributions`, { amount: 0 }), withId(g.id))).status).toBe(400)
    await oneBump(() => goalPATCH(req('PATCH', `/api/goals/${g.id}`, { archived: true }), withId(g.id)))
    expect((await lastSummary()).summary).toBe('Meta Carro novo arquivada')
    await oneBump(() => contribDELETE(req('DELETE', `/api/goals/${g.id}/contributions/${c1.id}`), { params: Promise.resolve({ id: g.id, cid: c1.id }) }))
    expect((await lastSummary()).summary).toBe('Aporte de R$ 1.500,00 removido da meta Carro novo')
    const snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.goals.find(x => x.id === g.id)?.contributions).toHaveLength(1)
    await oneBump(() => goalDELETE(req('DELETE', `/api/goals/${g.id}`), withId(g.id)))
    expect((await goalDELETE(req('DELETE', `/api/goals/${g.id}`), withId(g.id))).status).toBe(404)
  })
})

describe('quadro', () => {
  it('cria quadro, colunas e cartões; move cartão; cascata e travas 409', async () => {
    const snap0 = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    const principal = snap0.boards[0]
    expect(principal.columns.map(c => c.name)).toEqual(['Ideias', 'A fazer', 'Em andamento', 'Feito'])

    const b = await json<Board>(await oneBump(() => boardPOST(req('POST', '/api/boards', { name: 'Casa nova' }), none)))
    expect((await lastSummary()).summary).toBe('Quadro Casa nova criado')
    const col1 = await json<{ id: string }>(await oneBump(() => colPOST(req('POST', `/api/boards/${b.id}/columns`, { name: 'Pesquisar' }), withId(b.id))))
    const col2 = await json<{ id: string }>(await colPOST(req('POST', `/api/boards/${b.id}/columns`, { name: 'Comprar' }), withId(b.id)))
    expect((await colPOST(req('POST', '/api/boards/00000000-0000-4000-8000-000000000000/columns', { name: 'X' }), withId('00000000-0000-4000-8000-000000000000'))).status).toBe(404)

    const card = await json<{ id: string; column_id: string; amount: number }>(
      await oneBump(() => cardPOST(req('POST', '/api/board-cards', { column_id: col1.id, title: 'Sofá', amount: 2500 }), none)),
    )
    expect((await lastSummary()).summary).toBe('Cartão Sofá (R$ 2.500,00) criado em Pesquisar')
    expect((await cardPOST(req('POST', '/api/board-cards', { column_id: '00000000-0000-4000-8000-000000000000', title: 'X' }), none)).status).toBe(404)

    const moved = await json<{ column_id: string }>(await oneBump(() => cardPATCH(req('PATCH', `/api/board-cards/${card.id}`, { column_id: col2.id, position: 0.5 }), withId(card.id))))
    expect(moved.column_id).toBe(col2.id)
    expect((await lastSummary()).summary).toBe('Cartão Sofá movido para Comprar')
    let snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    const board = snap.boards.find(x => x.id === b.id)!
    expect(board.columns[1].cards.map(c => c.title)).toEqual(['Sofá'])
    expect(board.columns[1].cards[0].position).toBe(0.5)

    await oneBump(() => colPATCH(req('PATCH', `/api/board-columns/${col2.id}`, { name: 'Compras feitas' }), withId(col2.id)))
    await oneBump(() => boardPATCH(req('PATCH', `/api/boards/${b.id}`, { name: 'Casa' }), withId(b.id)))

    // apagar coluna leva o cartão junto
    await oneBump(() => colDELETE(req('DELETE', `/api/board-columns/${col2.id}`), withId(col2.id)))
    expect((await lastSummary()).summary).toBe('Coluna Compras feitas apagada e 1 cartão')
    expect((await cardDELETE(req('DELETE', `/api/board-cards/${card.id}`), withId(card.id))).status).toBe(404)
    // última coluna: 409
    const before = await getRev(db)
    const last = await colDELETE(req('DELETE', `/api/board-columns/${col1.id}`), withId(col1.id))
    expect(last.status).toBe(409)
    expect(await getRev(db)).toBe(before)

    await oneBump(() => boardDELETE(req('DELETE', `/api/boards/${b.id}`), withId(b.id)))
    // último quadro: 409
    const lastBoard = await boardDELETE(req('DELETE', `/api/boards/${principal.id}`), withId(principal.id))
    expect(lastBoard.status).toBe(409)
    snap = await json<Snapshot>(await snapshotGET(req('GET', '/api/snapshot'), none))
    expect(snap.boards).toHaveLength(1)

    const c2 = await json<{ id: string }>(await cardPOST(req('POST', '/api/board-cards', { column_id: principal.columns[0].id, title: 'Apagar' }), none))
    await oneBump(() => cardDELETE(req('DELETE', `/api/board-cards/${c2.id}`), withId(c2.id)))
  })
})

describe('atividade', () => {
  it('pagina por before, limite máximo 200 e validação', async () => {
    const all = await json<{ entries: ActivityEntry[] }>(await activityGET(req('GET', '/api/activity?limit=200'), none))
    expect(all.entries.length).toBeGreaterThan(10)
    const ats = all.entries.map(e => e.at)
    expect(ats).toEqual([...ats].sort().reverse())
    const p1 = await json<{ entries: ActivityEntry[] }>(await activityGET(req('GET', '/api/activity?limit=3'), none))
    expect(p1.entries).toHaveLength(3)
    const p2 = await json<{ entries: ActivityEntry[] }>(await activityGET(req('GET', `/api/activity?limit=3&before=${encodeURIComponent(p1.entries[2].at)}`), none))
    expect(p2.entries.every(e => e.at < p1.entries[2].at)).toBe(true)
    expect(p2.entries.length).toBeGreaterThan(0)
    expect((await activityGET(req('GET', '/api/activity?limit=201'), none)).status).toBe(400)
    for (const q of ['page=0', 'from=ontem', 'entities=senha', `q=${'x'.repeat(101)}`]) expect((await activityGET(req('GET', `/api/activity?${q}`), none)).status).toBe(400)
    expect((await activityGET(req('GET', '/api/activity?before=ontem'), none)).status).toBe(400)
    expect((await activityGET(req('GET', '/api/activity'), none)).status).toBe(200)
  })
})

describe('entrar e sair', () => {
  const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres!!'
  const protectedEnv = () => {
    vi.stubEnv('APP_PASSWORD', 'senha-certa')
    vi.stubEnv('SESSION_SECRET', SECRET)
  }

  it('aberto (dev sem senha): ok sem cookie e sem registrar', async () => {
    vi.stubEnv('APP_PASSWORD', '')
    vi.stubEnv('NODE_ENV', 'development')
    const before = await getRev(db)
    const r = await gatePOST(req('POST', '/api/gate', { password: 'qualquer' }), none)
    expect(r.status).toBe(200)
    expect(await getRev(db)).toBe(before)
  })

  it('produção sem variáveis: 503', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_PASSWORD', '')
    vi.stubEnv('SESSION_SECRET', '')
    const r = await gatePOST(req('POST', '/api/gate', { password: 'x' }), none)
    expect(r.status).toBe(503)
  })

  it('senha certa grava cookie e registra entrada; errada não registra; a 5ª dá 429 e registra o bloqueio uma vez', async () => {
    protectedEnv()
    vi.stubEnv('NODE_ENV', 'development')
    const ip = { 'x-forwarded-for': '7.7.7.7, 10.0.0.1' }
    const ok = await oneBump(() => gatePOST(req('POST', '/api/gate', { password: 'senha-certa' }, ip), none))
    expect(ok.status).toBe(200)
    const cookie = ok.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('poupi_session=')
    expect(cookie.toLowerCase()).toContain('httponly')
    expect(cookie).toContain('Max-Age=2592000')
    const a = await lastSummary()
    expect(a).toMatchObject({ entity: 'session', action: 'entrou', device: 'iPhone' })

    const bad = { 'x-forwarded-for': '8.8.8.8' }
    const before = await getRev(db)
    for (let i = 0; i < 4; i++) {
      const r = await gatePOST(req('POST', '/api/gate', { password: 'errada' }, bad), none)
      expect(r.status).toBe(401)
      expect((await json<{ error: string }>(r)).error).toBe('Senha incorreta.')
    }
    const fifth = await gatePOST(req('POST', '/api/gate', { password: 'errada' }, bad), none)
    expect(fifth.status).toBe(429)
    expect((await json<{ error: string }>(fifth)).error).toMatch(/daqui a 15 minutos/)
    expect(fifth.headers.get('retry-after')).toBe('900')
    // mesmo com a senha certa, fica bloqueado
    expect((await gatePOST(req('POST', '/api/gate', { password: 'senha-certa' }, bad), none)).status).toBe(429)
    expect(await getRev(db)).toBe(before + 1)
    expect(await lastSummary()).toMatchObject({ entity: 'session', action: 'bloqueou' })
    // outro IP continua entrando
    expect((await gatePOST(req('POST', '/api/gate', { password: 'senha-certa' }, { 'x-forwarded-for': '9.9.9.9' }), none)).status).toBe(200)
  })

  it('sair apaga o cookie e registra', async () => {
    protectedEnv()
    vi.stubEnv('NODE_ENV', 'development')
    const entrada = await gatePOST(req('POST', '/api/gate', { password: 'senha-certa' }, { 'x-forwarded-for': '6.6.6.6' }), none)
    const cookie = (entrada.headers.get('set-cookie') ?? '').split(';')[0]
    const r = await oneBump(() => logoutPOST(req('POST', '/api/gate/logout', undefined, { cookie }), none))
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(await lastSummary()).toMatchObject({ entity: 'session', action: 'saiu' })
  })
})
