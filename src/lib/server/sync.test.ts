import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { and, eq, isNotNull, sql } from 'drizzle-orm'
import { startSim, type SimCtx } from '../../../tests/pluggy-helper'
import { normalizeDescription } from '@/lib/domain/normalize'
import { createTestDb, type Db } from './db/client'
import { accounts, activityLog, bankItems, categoryRules, syncRuns, transactions } from './db/schema'
import { getRev } from './changes'
import { accountsNow } from '@/lib/domain/bank-reads'
import { registerBank } from './repo/banks'
import { listAccounts, listBanks } from './repo/snapshot'
import { createTransaction, listRecentTransactions } from './repo/transactions'
import { addDebtPayment, createDebt, getDebt } from './repo/debts'
import { createPlanItem } from './repo/plan'
import { runSync } from './sync'
import { HttpError } from './http'

let ctx: SimCtx
let db: Db

beforeAll(async () => {
  ctx = await startSim()
})
afterAll(async () => {
  await ctx.close()
})
beforeEach(async () => {
  await ctx.prepare()
  db = await createTestDb()
})
afterEach(() => vi.unstubAllEnvs())

const all = () => db.select().from(transactions)
const total = () => ctx.sim.transacoes.length
const force = { trigger: 'manual', force: true } as const

// transação crua do Pluggy para acrescentar no simulado
function raw(over: Record<string, unknown>) {
  return {
    id: 'extra-' + Math.random().toString(36).slice(2),
    description: 'COMPRA EXTRA',
    descriptionRaw: 'COMPRA EXTRA',
    currencyCode: 'BRL',
    amount: -10,
    date: `${ctx.sim.estado.hoje}T00:00:00.000Z`,
    balance: null,
    category: 'Eating out',
    categoryId: '11010000',
    accountId: 'acc-itau-cc',
    status: 'POSTED',
    type: 'DEBIT',
    merchant: null,
    ...over,
  }
}

describe('importação completa', () => {
  it('registra os bancos do ambiente, grava contas e lançamentos e sobe o rev uma vez', async () => {
    const rev0 = await getRev(db)
    const s = await runSync(db, force)
    expect(s).toMatchObject({ skipped: false, imported: total(), updated: 0, removed: 0, reconciled: 0, reconnect: [], errors: [] })
    expect((await all()).length).toBe(total())

    const banks = await db.select().from(bankItems).orderBy(bankItems.item_id)
    expect(banks.map(b => [b.item_id, b.name, b.status, b.connector_name])).toEqual([
      ['item-itau', 'Itaú', 'ok', 'MeuPluggy'],
      ['item-nubank', 'Nubank', 'ok', 'MeuPluggy'],
    ])
    expect(banks.every(b => b.last_sync_at && !b.last_error)).toBe(true)

    const accs = await db.select().from(accounts)
    expect(accs).toHaveLength(3)
    const card = accs.find(a => a.external_id === 'acc-nubank-cartao')!
    expect(card).toMatchObject({ type: 'CREDIT', bank_name: 'Nubank', credit_limit_cents: 800000 })
    expect(accs.find(a => a.external_id === 'acc-itau-cc')).toMatchObject({ bank_name: 'Itaú', balance_cents: 1235040 })
    expect(accs.find(a => a.external_id === 'acc-nubank-conta')?.balance_cents).toBe(348217)

    expect(await getRev(db)).toBe(rev0 + 1)
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(entry.summary).toMatch(new RegExp(`^Importação dos bancos: ${total()} lançamentos novos`))
    expect(entry.device).toBe('Importação manual')
    expect(entry.summary).not.toMatch(/[—–]/)

    const [run] = await db.select().from(syncRuns)
    expect(run).toMatchObject({ trigger: 'manual', imported: total(), error: null })
    expect(run.finished_at).not.toBeNull()
  })

  it('rodar duas vezes não duplica e a segunda rodada não sobe o rev', async () => {
    await runSync(db, force)
    const rev1 = await getRev(db)
    const activity1 = (await db.select().from(activityLog)).length
    const s2 = await runSync(db, { trigger: 'auto', force: true })
    expect(s2).toMatchObject({ skipped: false, imported: 0, updated: 0, removed: 0, reconciled: 0 })
    expect((await all()).length).toBe(total())
    expect(await getRev(db)).toBe(rev1)
    expect((await db.select().from(activityLog)).length).toBe(activity1)
    const ext = await db.select({ n: sql<number>`count(distinct ${transactions.external_id})` }).from(transactions)
    expect(Number(ext[0].n)).toBe(total())
  })

  it('o gatilho define o aparelho da atividade (cron e auto = automática)', async () => {
    await runSync(db, { trigger: 'cron', force: true })
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(entry.device).toBe('Importação automática')
  })

  it('paginação: segue o cursor next com páginas de 50', async () => {
    await ctx.control({ tamanhoPagina: 50 })
    const s = await runSync(db, force)
    expect(s.imported).toBe(total())
    expect((await all()).length).toBe(total())
    const { chamadas } = await ctx.control()
    expect(chamadas['GET /v2/transactions']).toBeGreaterThan(5)
  })

  it('status: pago, pendente (hoje) e agendado (futuro)', async () => {
    await runSync(db, force)
    const rows = await all()
    const por = (st: string) => rows.filter(r => r.status === st)
    expect(por('pendente').map(r => r.description)).toEqual(['PADARIA PAO DOURADO'])
    expect(por('agendado').map(r => r.description)).toEqual(['PAGTO BOLETO IMOBILIARIA CENTRAL ALUGUEL'])
    expect(por('agendado')[0].date > ctx.sim.estado.hoje).toBe(true)
    expect(por('pago').length).toBe(total() - 2)
  })

  it('parcelas, comerciante e valor sempre positivo em centavos', async () => {
    await runSync(db, force)
    const mag = (await all()).filter(r => r.description.startsWith('MAGAZINE LUIZA'))
    expect(mag.length).toBeGreaterThanOrEqual(6)
    expect(mag.every(r => r.installment_total === 10 && r.installment_number && r.merchant === 'Magazine Luiza')).toBe(true)
    expect(mag[0].amount_cents).toBe(24990)
    expect((await all()).every(r => r.amount_cents > 0)).toBe(true)
  })
})

describe('classificação', () => {
  it('natureza gravada: transferência própria, fatura, CDB, estorno e pagamento recebido no cartão', async () => {
    await runSync(db, force)
    const rows = await all()
    const nat = (desc: string) => new Set(rows.filter(r => r.description.startsWith(desc)).map(r => r.nature))
    expect(nat('PIX ENVIADO MESMA TITULARIDADE')).toEqual(new Set(['transferencia']))
    expect(nat('Transferência de Pix Mesma Titularidade')).toEqual(new Set(['transferencia']))
    expect(nat('APLICACAO CDB')).toEqual(new Set(['investimento']))
    expect(nat('PAGAMENTO DE FATURA')).toEqual(new Set(['fatura']))
    expect(nat('ESTORNO AMAZON')).toEqual(new Set(['estorno']))
    // pagamento recebido no cartão NÃO vira renda
    expect(nat('PAGAMENTO RECEBIDO')).toEqual(new Set(['fatura']))
    const cardCredits = await db
      .select()
      .from(transactions)
      .innerJoin(accounts, eq(transactions.account_id, accounts.id))
      .where(and(eq(accounts.type, 'CREDIT'), eq(transactions.type, 'receita')))
    expect(cardCredits.length).toBeGreaterThan(0)
    expect(cardCredits.every(r => r.transactions.nature !== 'comum')).toBe(true)
    // salário e Pix de terceiros continuam renda
    expect(nat('PAGTO SALARIO')).toEqual(new Set(['comum']))
    expect(nat('PIX RECEBIDO JOAO')).toEqual(new Set(['comum']))
  })

  it('a compra das 22h30 cai no dia certo (Brasília)', async () => {
    await runSync(db, force)
    const bar = ctx.sim.transacoes.find(t => t.description === 'BAR DO ALEMAO')!
    expect(bar.date).toMatch(/T01:30:00/)
    const [row] = await db.select().from(transactions).where(eq(transactions.external_id, bar.id))
    expect(row.date).toBe(bar.createdAt.slice(0, 10))
    expect(row.date < bar.date.slice(0, 10)).toBe(true)
  })

  it('leva a categoria da Pluggy para a do app, original quando não conhece, "Outros" sem categoria', async () => {
    await ctx.control({
      extras: [
        raw({ id: 'x-sem-categoria', description: 'COISA SEM CATEGORIA', category: null, categoryId: null, amount: -5.5 }),
        raw({ id: 'x-so-ingles', description: 'LOJA DESCONHECIDA', category: 'Pets', categoryId: '99999999', amount: -7 }),
      ],
    })
    await runSync(db, force)
    const cat = async (id: string) => (await db.select().from(transactions).where(eq(transactions.external_id, id)))[0].category
    expect(await cat('x-sem-categoria')).toBe('Outros')
    expect(await cat('x-so-ingles')).toBe('Pets')
    const sup = (await all()).find(r => r.description.includes('BRETAS'))!
    expect(sup.category).toBe('Mercado')
  })

  it('Pix do dono para ele mesmo é transferência, mesmo com o nome cortado; para outra pessoa conta como gasto', async () => {
    await ctx.control({
      extras: [
        raw({ id: 'x-proprio', description: 'Transferência enviada pelo Pix|Titular Simul', category: 'Transfer - PIX', amount: -100 }),
        raw({ id: 'x-outro', description: 'Transferência enviada pelo Pix|MARIA APARECIDA S', category: 'Transfer - PIX', amount: -50 }),
      ],
    })
    await runSync(db, force)
    const por = async (id: string) => (await db.select().from(transactions).where(eq(transactions.external_id, id)))[0]
    expect(await por('x-proprio')).toMatchObject({ nature: 'transferencia', description: 'Pix para Titular Simul' })
    expect(await por('x-outro')).toMatchObject({ nature: 'comum', type: 'despesa', description: 'Pix para Maria Aparecida S' })
  })

  it('aplica as regras de categoria do dono na importação', async () => {
    const key = normalizeDescription('NETFLIX.COM', 'Netflix')
    await db.insert(categoryRules).values({ key, type: 'despesa', category: 'Lazer' })
    await runSync(db, force)
    const netflix = (await all()).filter(r => r.description === 'NETFLIX.COM')
    expect(netflix.length).toBeGreaterThan(3)
    expect(netflix.every(r => r.category === 'Lazer')).toBe(true)
    const spotify = (await all()).find(r => r.description === 'SPOTIFY')!
    expect(spotify.category).toBe('Assinaturas')
  })
})

describe('lançamentos que já existem', () => {
  it('atualiza valor, descrição e data, mas não toca em categoria ou natureza travadas', async () => {
    await runSync(db, force)
    // os dois mais recentes (a busca incremental só relê os últimos 15 dias)
    const alvo = ctx.sim.transacoes.filter(t => t.description === 'NETFLIX.COM').at(-1)!
    const livre = ctx.sim.transacoes.filter(t => t.description.startsWith('PAGTO SALARIO')).at(-1)!
    await db.update(transactions).set({ category: 'Lazer', category_locked: true, nature: 'ignorada', nature_locked: true }).where(eq(transactions.external_id, alvo.id))
    const rev = await getRev(db)
    alvo.amount = -60.5
    alvo.description = 'NETFLIX.COM BRASIL'
    alvo.category = 'Eating out'
    alvo.categoryId = '11010000'
    livre.amount = 7000

    const s = await runSync(db, force)
    expect(s).toMatchObject({ imported: 0, updated: 2, removed: 0 })
    const [a] = await db.select().from(transactions).where(eq(transactions.external_id, alvo.id))
    expect(a).toMatchObject({ amount_cents: 6050, description: 'NETFLIX.COM BRASIL', category: 'Lazer', nature: 'ignorada', category_locked: true })
    const [b] = await db.select().from(transactions).where(eq(transactions.external_id, livre.id))
    expect(b.amount_cents).toBe(700000)
    expect(await getRev(db)).toBe(rev + 1)
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync')).orderBy(sql`${activityLog.at} desc`).limit(1)
    expect(entry.summary).toBe('Importação dos bancos: 2 atualizados')
  })

  it('pendente que vira lançamento efetivado ganha a categoria do banco', async () => {
    await ctx.control({ extras: [raw({ id: 'x-pend', description: 'LOJA NOVA', category: null, categoryId: null, amount: -33, status: 'PENDING' })] })
    await runSync(db, force)
    expect((await db.select().from(transactions).where(eq(transactions.external_id, 'x-pend')))[0]).toMatchObject({ status: 'pendente', category: 'Outros' })
    const extra = (ctx.sim.estado.extras as Array<Record<string, unknown>>).find(e => e.id === 'x-pend')!
    extra.status = 'POSTED'
    extra.category = 'Pharmacy'
    extra.categoryId = '18020000'
    await runSync(db, force)
    expect((await db.select().from(transactions).where(eq(transactions.external_id, 'x-pend')))[0]).toMatchObject({ status: 'pago', category: 'Saúde' })
  })

  it('pendente que some do banco é removido (e o agendado também)', async () => {
    await runSync(db, force)
    const rev = await getRev(db)
    await ctx.control({ semPendentes: true })
    const s = await runSync(db, force)
    expect(s.removed).toBe(2)
    const rows = await all()
    expect(rows.some(r => r.status === 'pendente' || r.status === 'agendado')).toBe(false)
    expect(rows.length).toBe(total() - 2)
    expect(await getRev(db)).toBe(rev + 1)
  })

  it('o dinheiro guardado (caixinhas) entra no banco certo, sem virar lançamento', async () => {
    await runSync(db, force)
    const bancos = await db.select().from(bankItems)
    expect(bancos.find(b => b.item_id === 'item-nubank')!.invested_cents).toBe(155035)
    expect(bancos.find(b => b.item_id === 'item-itau')!.invested_cents).toBeNull()
  })

  it('lançamento recriado pela Pluggy com outro id não entra em dobro e mantém o que o dono escolheu', async () => {
    await ctx.control({ extras: [raw({ id: 'c1', description: 'LOJA DA ESQUINA', amount: -50 })] })
    await runSync(db, force)
    await db.update(transactions).set({ category: 'Lazer', category_locked: true, notes: 'presente' }).where(eq(transactions.external_id, 'c1'))
    const antes = (await all()).length
    const e = (ctx.sim.estado.extras as Array<Record<string, unknown>>)[0]
    const d = new Date(`${ctx.sim.estado.hoje}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 2)
    Object.assign(e, { id: 'c1-novo', date: `${d.toISOString().slice(0, 10)}T00:00:00.000Z` })
    expect(await runSync(db, force)).toMatchObject({ imported: 0, removed: 0, updated: 1 })
    expect((await all()).length).toBe(antes)
    expect((await all()).filter(r => r.description === 'LOJA DA ESQUINA')).toMatchObject([{ external_id: 'c1-novo', category: 'Lazer', notes: 'presente' }])
  })

  it('manual unido a um pendente que efetiva com outro id continua um só; se o banco desiste, volta a ser só do dono', async () => {
    await db.insert(transactions).values({ description: 'Feira', amount_cents: 10000, type: 'despesa', category: 'Mercado', date: ctx.sim.estado.hoje, status: 'pago', nature: 'comum', source: 'manual' })
    await ctx.control({ extras: [raw({ id: 'pend-1', description: 'COMPRA PENDENTE', amount: -100, status: 'PENDING' })] })
    expect((await runSync(db, force)).reconciled).toBe(1)
    const e = (ctx.sim.estado.extras as Array<Record<string, unknown>>)[0]
    Object.assign(e, { id: 'post-1', description: 'FEIRA LIVRE', status: 'POSTED' })
    expect((await runSync(db, force)).imported).toBe(0)
    const feira = async () => (await all()).filter(r => r.amount_cents === 10000)
    expect(await feira()).toMatchObject([{ external_id: 'post-1', source: 'manual', description: 'Feira', status: 'pago' }])
    ;(ctx.sim.estado.extras as unknown[]).length = 0
    await runSync(db, force)
    expect(await feira()).toMatchObject([{ external_id: null, account_id: null, source: 'manual', status: 'pago' }])
  })

  it('duas compras iguais no mesmo dia continuam duas, mesmo recriadas', async () => {
    await ctx.control({ extras: [raw({ id: 'g1', description: 'CAFE', amount: -7 }), raw({ id: 'g2', description: 'CAFE', amount: -7 })] })
    await runSync(db, force)
    for (const e of ctx.sim.estado.extras as Array<Record<string, unknown>>) e.id = `${e.id}-novo`
    await runSync(db, force)
    expect((await all()).filter(r => r.description === 'CAFE').map(r => r.external_id).sort()).toEqual(['g1-novo', 'g2-novo'])
  })

  it('banco reconectado com itemId e ids novos não duplica contas nem lançamentos, e o antigo sai', async () => {
    await runSync(db, force)
    const antes = await all()
    await ctx.control({ reconectado: { de: 'item-itau', para: 'item-itau-2' } })
    await registerBank(db, { itemId: 'item-itau-2', name: 'MeuPluggy' })
    const s = await runSync(db, { trigger: 'manual', force: true, itemId: 'item-itau-2' })
    expect(s).toMatchObject({ imported: 0, removed: 0, errors: [], reconnect: [] })
    const depois = await all()
    expect(depois.length).toBe(antes.length)
    expect(depois.map(r => r.id).sort()).toEqual(antes.map(r => r.id).sort())
    expect((await db.select().from(accounts)).length).toBe(3)
    const bancos = await db.select().from(bankItems)
    expect(bancos.map(b => `${b.item_id}|${b.name}`).sort()).toEqual(['item-itau-2|Itaú', 'item-nubank|Nubank'])
    // a rodada seguinte (com o antigo ainda na configuração) não traz nada de volta
    expect(await runSync(db, force)).toMatchObject({ imported: 0, removed: 0, reconnect: [] })
  })

  it('resposta incompleta da Pluggy não apaga o histórico', async () => {
    await runSync(db, force)
    const antes = (await all()).length
    const txs = ctx.sim.transacoes as unknown as Array<{ accountId: string }>
    const tirados = txs.filter(t => t.accountId === 'acc-itau-cc').slice(-30)
    for (const t of tirados) t.accountId = 'sumiu'
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await runSync(db, force)).removed).toBe(0)
    expect((await all()).length).toBe(antes)
    expect(spy).toHaveBeenCalled()
  })

  it('lançamento que chega atrasado, com data antiga, também entra', async () => {
    await runSync(db, force)
    const velha = '2026-07-20'
    const recente = ctx.sim.estado.hoje
    await ctx.control({
      extras: [
        raw({ id: 'x-velha', amount: -11, date: `${velha}T00:00:00.000Z` }),
        raw({ id: 'x-recente', amount: -12, date: `${recente}T00:00:00.000Z` }),
      ],
    })
    const s = await runSync(db, force)
    expect(s.imported).toBe(2)
    expect((await db.select().from(transactions).where(eq(transactions.external_id, 'x-velha'))).length).toBe(1)
  })

  it('agendado no futuro não empurra a janela de busca para frente', async () => {
    await runSync(db, force)
    // atrasado de 5 dias: está dentro dos 15 dias antes do último importado
    const d = new Date(`${ctx.sim.estado.hoje}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 5)
    await ctx.control({ extras: [raw({ id: 'x-atrasada', amount: -9, date: `${d.toISOString().slice(0, 10)}T00:00:00.000Z` })] })
    expect((await runSync(db, force)).imported).toBe(1)
  })
})

describe('lançamento manual igual ao do banco', () => {
  it('é unido ao importado: não duplica, ganha external_id e mantém texto, categoria e nota do dono', async () => {
    const [manual] = await db
      .insert(transactions)
      .values({ description: 'Meu corte de cabelo', amount_cents: 77777, type: 'despesa', category: 'Beleza', date: ctx.sim.estado.hoje, notes: 'combinado com o Zé', source: 'manual' })
      .returning()
    await ctx.control({ extras: [raw({ id: 'x-corte', description: 'PIX ENVIADO BARBEARIA DO ZE', amount: -777.77, category: 'Transfer - PIX', categoryId: '05070000' })] })
    const s = await runSync(db, force)
    expect(s).toMatchObject({ imported: total(), reconciled: 1 })
    // 268 do banco (um deles foi para o manual) + o manual unido
    expect((await all()).length).toBe(total() + 1)
    const [u] = await db.select().from(transactions).where(eq(transactions.id, manual.id))
    expect(u).toMatchObject({ external_id: 'x-corte', source: 'manual', description: 'Meu corte de cabelo', category: 'Beleza', notes: 'combinado com o Zé' })
    expect(u.account_id).not.toBeNull()
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(entry.summary).toContain('1 unido a lançamento manual')

    // rodadas seguintes não mexem no texto do dono
    ;(ctx.sim.estado.extras as Array<Record<string, unknown>>)[0].description = 'PIX ENVIADO BARBEARIA DO ZE LTDA'
    await runSync(db, force)
    const [again] = await db.select().from(transactions).where(eq(transactions.id, manual.id))
    expect(again.description).toBe('Meu corte de cabelo')
  })

  it('um manual só casa com um lançamento do banco', async () => {
    await db.insert(transactions).values({ description: 'Almoço', amount_cents: 4242, type: 'despesa', category: 'Restaurantes', date: ctx.sim.estado.hoje, source: 'manual' })
    await ctx.control({ extras: [raw({ id: 'x-a', amount: -42.42 }), raw({ id: 'x-b', amount: -42.42 })] })
    const s = await runSync(db, force)
    expect(s.reconciled).toBe(1)
    expect((await db.select().from(transactions).where(isNotNull(transactions.external_id))).length).toBe(total() + 2)
  })
})

describe('plano do mês ligado a uma dívida', () => {
  const pix = (over: Record<string, unknown> = {}) => raw({ description: 'Transferência enviada pelo Pix|Beatriz Lima Rocha', descriptionRaw: null, amount: -200, ...over })
  const setup = async () => {
    const debt = await createDebt(db, { name: 'Bia', total: 500 })
    await createPlanItem(db, { kind: 'conta', name: 'Bia', amount: 200, moment: 'comissao', match: ['BEATRIZ LIMA ROCHA'], debt_id: debt.id })
    return async () => (await getDebt(db, debt.id))!
  }

  it('o Pix que chega do banco abate a dívida uma vez, quando é confirmado, mesmo recriado com outro id', async () => {
    const debt = await setup()
    await ctx.control({ extras: [pix({ id: 'pix-a', status: 'PENDING' })] })
    await runSync(db, force)
    expect((await debt()).payments).toEqual([])
    const visto = (ctx.sim.estado.extras as Array<Record<string, unknown>>)[0]
    Object.assign(visto, { id: 'pix-b', status: 'POSTED' })
    await runSync(db, force)
    expect((await debt()).payments.map((p) => p.amount)).toEqual([200])
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'debt'))
    expect(entry.summary).toBe('Pagamento de R$ 200,00 na dívida Bia, visto no extrato')

    visto.id = 'pix-c'
    await runSync(db, force)
    expect((await debt()).payments.map((p) => p.amount)).toEqual([200])
  })

  it('já anotado na mão: o banco só confirma', async () => {
    const debt = await setup()
    await addDebtPayment(db, (await debt()).id, { amount: 200, date: ctx.sim.estado.hoje })
    await ctx.control({ extras: [pix({ id: 'pix-d' })] })
    await runSync(db, force)
    const { payments } = await debt()
    expect(payments).toHaveLength(1)
    expect(payments[0].transaction_id).not.toBeNull()
  })
})

describe('bancos com problema', () => {
  it('consentimento vencido em um banco marca reconnect e não derruba o outro', async () => {
    await ctx.control({ loginError: ['item-itau'] })
    const s = await runSync(db, force)
    expect(s.reconnect).toEqual(['Itaú'])
    expect(s.errors).toEqual([])
    const [itau] = await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-itau'))
    const [nu] = await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-nubank'))
    expect(itau.status).toBe('reconnect')
    expect(itau.last_error).toMatch(/Reconecte/)
    expect(nu.status).toBe('ok')
    const rows = await all()
    expect(rows.length).toBeGreaterThan(50)
    expect(rows.length).toBeLessThan(total())
    expect(await db.select().from(accounts).where(eq(accounts.item_id, 'item-itau'))).toHaveLength(0)
    const [entry] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(entry.summary).toContain('Itaú precisa ser reconectado')

    // reconectou: volta ao normal
    await ctx.control({ loginError: [] })
    const s2 = await runSync(db, force)
    expect(s2.reconnect).toEqual([])
    expect((await all()).length).toBe(total())
    expect((await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-itau')))[0]).toMatchObject({ status: 'ok', last_error: null })
  })

  it('outro erro marca error com a mensagem e segue com os demais', async () => {
    // item que o simulado não conhece: 404 só para ele
    vi.stubEnv('PLUGGY_ITEM_IDS', 'item-nubank:Nubank,item-fantasma:Banco Fantasma')
    const s = await runSync(db, force)
    expect(s.errors).toHaveLength(1)
    expect(s.errors[0]).toMatch(/^Banco Fantasma: .*404/)
    expect(s.reconnect).toEqual([])
    const [f] = await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-fantasma'))
    expect(f.status).toBe('error')
    expect(f.last_error).toMatch(/404/)
    expect((await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-nubank')))[0].status).toBe('ok')
    expect((await all()).length).toBeGreaterThan(50)
    // um banco funcionou: a rodada conta como boa
    const [run] = await db.select().from(syncRuns)
    expect(run.error).toBeNull()
  })

  it('Pluggy fora do ar: todos com erro, a rodada fica como ruim e a próxima não pula', async () => {
    vi.stubEnv('PLUGGY_API_URL', 'http://127.0.0.1:1')
    resetCache()
    const s = await runSync(db, force)
    expect(s.errors).toHaveLength(2)
    expect(s.imported).toBe(0)
    const [run] = await db.select().from(syncRuns)
    expect(run.error).toMatch(/Pluggy/)
    const s2 = await runSync(db, { trigger: 'auto' })
    expect(s2.skipped).toBe(false)
  })

  it('sem chaves da Pluggy: 501 em português', async () => {
    vi.stubEnv('PLUGGY_CLIENT_ID', '')
    await expect(runSync(db, force)).rejects.toMatchObject({ status: 501 })
    await expect(runSync(db, force)).rejects.toBeInstanceOf(HttpError)
  })

  it('com refresh pede atualização do banco', async () => {
    await runSync(db, { ...force, refresh: true })
    const { chamadas } = await ctx.control()
    expect(chamadas['PATCH /items/:id']).toBe(2)
  })
})

describe('intervalo e trava', () => {
  it('sem force pula se a última boa tem menos de 6 h (sem chamar a Pluggy) e roda depois', async () => {
    await runSync(db, { trigger: 'auto' })
    const semControle = async () => {
      const { ['POST /_controle']: _ignorado, ...resto } = (await ctx.control()).chamadas
      void _ignorado
      return resto
    }
    const antes = await semControle()
    const s = await runSync(db, { trigger: 'auto' })
    expect(s).toMatchObject({ skipped: true, imported: 0 })
    expect(await semControle()).toEqual(antes)
    expect((await db.select().from(syncRuns)).length).toBe(1)

    await db.update(syncRuns).set({ finished_at: new Date(Date.now() - 7 * 3600 * 1000) })
    const s2 = await runSync(db, { trigger: 'auto' })
    expect(s2.skipped).toBe(false)
  })

  it('force ignora as 6 h', async () => {
    await runSync(db, { trigger: 'auto' })
    expect((await runSync(db, { trigger: 'manual', force: true })).skipped).toBe(false)
  })

  it('duas importações ao mesmo tempo: a rodada em andamento (menos de 5 min) bloqueia', async () => {
    const [vivo] = await db.insert(syncRuns).values({ trigger: 'manual' }).returning()
    const s = await runSync(db, force)
    expect(s.skipped).toBe(true)
    expect((await all()).length).toBe(0)
    expect((await ctx.control()).chamadas['GET /v2/transactions'] ?? 0).toBe(0)

    // rodada morta (mais de 5 min sem terminar) é descartada
    await db.update(syncRuns).set({ started_at: new Date(Date.now() - 6 * 60 * 1000) }).where(eq(syncRuns.id, vivo.id))
    const s2 = await runSync(db, force)
    expect(s2.skipped).toBe(false)
    const [velho] = await db.select().from(syncRuns).where(eq(syncRuns.id, vivo.id))
    expect(velho.finished_at).not.toBeNull()
    expect(velho.error).toMatch(/interrompida/)
  })

  it('chamadas simultâneas não duplicam nada', async () => {
    const [a, b] = await Promise.all([runSync(db, force), runSync(db, force)])
    expect(a.imported + b.imported).toBe(total())
    expect((await all()).length).toBe(total())
    // nenhuma rodada fica "em andamento"
    expect((await db.select().from(syncRuns)).every(r => r.finished_at !== null)).toBe(true)
  })

  it('itemId importa só aquele banco e erra 404 se não existe', async () => {
    await db.insert(bankItems).values({ item_id: 'item-nubank', name: 'Nubank' })
    vi.stubEnv('PLUGGY_ITEM_IDS', '')
    const s = await runSync(db, { ...force, itemId: 'item-nubank' })
    expect(s.imported).toBeGreaterThan(0)
    expect((await db.select().from(accounts)).map(a => a.item_id)).toEqual(['item-nubank', 'item-nubank'])
    await expect(runSync(db, { ...force, itemId: 'nao-existe' })).rejects.toMatchObject({ status: 404 })
    // a rodada que falhou não fica presa como "em andamento"
    expect((await db.select().from(syncRuns)).every(r => r.finished_at !== null)).toBe(true)
  })
})

// o cache de chave/categorias é de módulo: ao trocar o endereço da Pluggy, zera
import { resetPluggyCache } from './pluggy'
function resetCache() {
  resetPluggyCache()
}

describe('leitura do banco a cada 24 h', () => {
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const DAY = 24 * 60
  const auto = { trigger: 'auto' } as const

  it('guarda a hora da leitura e da próxima no snapshot', async () => {
    const lido = ago(60)
    await ctx.control({ lido })
    await runSync(db, force)
    const banks = await listBanks(db)
    expect(banks.map(b => b.read_at)).toEqual([lido, lido])
    expect(Date.parse(banks[0].next_read_at!) - Date.parse(lido)).toBe(DAY * 60_000)
  })

  it('passou da hora da leitura: a busca automática não espera as 6 h, e não repete à toa', async () => {
    // importou há pouco, mas com a leitura de ontem
    await ctx.control({ lido: ago(DAY + 5) })
    await runSync(db, force)
    await db.update(syncRuns).set({ started_at: new Date(Date.now() - 30 * 60_000), finished_at: new Date(Date.now() - 30 * 60_000) })
    await ctx.control({ lido: ago(5) })
    expect((await runSync(db, auto)).skipped).toBe(false)
    expect((await runSync(db, auto)).skipped).toBe(true)
  })

  it('leitura atrasada: tenta de novo só depois de 10 minutos', async () => {
    await ctx.control({ lido: ago(DAY + 60) })
    await runSync(db, force)
    expect((await runSync(db, auto)).skipped).toBe(true)
    await db.update(syncRuns).set({ started_at: new Date(Date.now() - 11 * 60_000), finished_at: new Date(Date.now() - 11 * 60_000) })
    expect((await runSync(db, auto)).skipped).toBe(false)
  })

  it('depósito registrado na conta se une ao do banco, continua salário e não dobra', async () => {
    await ctx.control({ lido: ago(60) })
    await runSync(db, force)
    const [itau] = await db.select().from(accounts).where(eq(accounts.external_id, 'acc-itau-cc'))
    const [nubank] = await db.select().from(accounts).where(eq(accounts.external_id, 'acc-nubank-conta'))
    const input = { description: 'Salário em dinheiro', amount: 777.77, type: 'receita' as const, category: 'Salário', date: ctx.sim.estado.hoje }
    const dep = await createTransaction(db, { ...input, account_id: itau.id })
    const outra = await createTransaction(db, { ...input, account_id: nubank.id })
    const now = async () => accountsNow(await listAccounts(db), await listBanks(db), await listRecentTransactions(db)).find(a => a.id === itau.id)!.balance
    expect(await now()).toBe(13128.17)

    await ctx.control({ lido: new Date().toISOString(), saldos: { 'acc-itau-cc': 13128.17 }, extras: [raw({ id: 'dep-1', amount: 777.77, type: 'CREDIT', description: 'TRANSFERENCIA TITULAR SIMULADO', category: 'Same person transfer', categoryId: '04000000' })] })
    const s = await runSync(db, force)
    expect(s).toMatchObject({ imported: 0, reconciled: 1 })
    const [row] = await db.select().from(transactions).where(eq(transactions.id, dep.id))
    expect(row).toMatchObject({ external_id: 'dep-1', category: 'Salário', nature: 'comum', account_id: itau.id })
    // o da outra conta, com o mesmo valor, não é confundido
    expect((await db.select().from(transactions).where(eq(transactions.id, outra.id)))[0].external_id).toBeNull()
    expect(await now()).toBe(13128.17)
    expect(await runSync(db, force)).toMatchObject({ imported: 0, updated: 0, reconciled: 0 })
  })
})
