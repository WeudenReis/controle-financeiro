import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PlanItemInput } from '@/types/finance'
import { addMonths, monthKey, todayBR } from '@/lib/domain/dates'
import { createTestDb, type Db } from './db/client'
import { accounts, bankItems, debtPayments, debts, planItems, transactions } from './db/schema'
import { removeBank } from './repo/banks'
import { addDebtPayment, createDebt, getDebt } from './repo/debts'
import { createPlanItem, deleteDebtPayment, getPlanItem, payDebtsFromPlan, setPlanLink, setPlanMark, updatePlanItem } from './repo/plan'
import { createTransaction, deleteTransaction, updateTransaction } from './repo/transactions'

const today = todayBR()
const month = monthKey(today)
let db: Db
beforeAll(async () => {
  db = await createTestDb()
})
beforeEach(async () => {
  for (const table of [planItems, debts, transactions]) await db.delete(table)
})

const pix = (amount: number, description = 'Pix para Beatriz Lima Rocha', date = today) => createTransaction(db, { description, amount, type: 'despesa', category: 'Outros', date })
const conta = (name: string, amount: number, debt_id: string | null, extra: Partial<PlanItemInput> = {}) => createPlanItem(db, { kind: 'conta', name, amount, moment: 'comissao', match: ['BEATRIZ LIMA ROCHA'], debt_id, ...extra })
const divida = (name: string, total = 1000) => createDebt(db, { name, total })
const pays = async (id: string) => (await getDebt(db, id))!.payments.map((p) => p.amount)
const link = (transaction_id: string, item_id: string | null) => setPlanLink(db, { transaction_id, item_id, month: item_id ? month : null })

describe('o plano abate as dívidas', () => {
  it('trocar a dívida da conta leva o pagamento junto', async () => {
    const [a, b] = [await divida('Ana'), await divida('Bia')]
    const item = await conta('Pix do mês', 200, a.id)
    await pix(200)
    await payDebtsFromPlan(db)
    expect([await pays(a.id), await pays(b.id)]).toEqual([[200], []])
    await updatePlanItem(db, item.id, { debt_id: b.id })
    await payDebtsFromPlan(db)
    expect([await pays(a.id), await pays(b.id)]).toEqual([[], [200]])
    expect(await payDebtsFromPlan(db)).toEqual([])
  })

  it('trocar a dívida quando já anotei na mão na certa: fica um pagamento só, sem erro', async () => {
    const [a, b] = [await divida('Ana'), await divida('Bia')]
    const item = await conta('Pix do mês', 200, a.id)
    await pix(200)
    await payDebtsFromPlan(db)
    await addDebtPayment(db, b.id, { amount: 200, date: today })
    await updatePlanItem(db, item.id, { debt_id: b.id })
    await payDebtsFromPlan(db)
    expect((await pays(a.id)).concat(await pays(b.id)).reduce((s, x) => s + x, 0)).toBe(200)
    expect(await pays(b.id)).toEqual([200])
  })

  it('um Pix para duas dívidas abate as duas; para duas contas da mesma, abate a soma', async () => {
    const [a, b, c] = [await divida('Ana'), await divida('Bia'), await divida('Caio')]
    await conta('Uma', 200, a.id)
    await conta('Outra', 110, b.id)
    await pix(310)
    await conta('Parte 1', 100, c.id, { match: ['CAIO PRADO NUNES'] })
    await conta('Parte 2', 90, c.id, { match: ['CAIO PRADO NUNES'] })
    await pix(190, 'Pix para Caio Prado Nunes')
    await payDebtsFromPlan(db)
    expect([await pays(a.id), await pays(b.id), await pays(c.id)]).toEqual([[200], [110], [190]])
    expect(await payDebtsFromPlan(db)).toEqual([])
  })

  it('o pagamento acompanha o lançamento: valor corrigido, ignorado e apagado', async () => {
    const a = await divida('Ana')
    await conta('Pix do mês', 200, a.id)
    const t = await pix(200)
    await payDebtsFromPlan(db)
    await updateTransaction(db, t.id, { amount: 150 })
    expect(await payDebtsFromPlan(db)).toEqual([{ debt_id: a.id, name: 'Ana', amount: 150, change: 'corrigido' }])
    await updateTransaction(db, t.id, { nature: 'ignorada' })
    expect(await payDebtsFromPlan(db)).toMatchObject([{ amount: 150, change: 'tirado' }])
    const u = await pix(200)
    await payDebtsFromPlan(db)
    await deleteTransaction(db, u.id)
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([])
  })

  it('o que foi anotado na mão nunca é apagado nem corrigido sozinho', async () => {
    const a = await divida('Ana')
    await conta('Pix do mês', 200, a.id)
    await addDebtPayment(db, a.id, { amount: 200, date: today, note: 'em dinheiro, na mão' })
    // centavos de diferença: é o mesmo pagamento
    const t = await pix(200.5)
    expect(await payDebtsFromPlan(db)).toEqual([])
    await link(t.id, null)
    const debt = (await getDebt(db, a.id))!
    expect(debt.payments).toMatchObject([{ amount: 200, note: 'em dinheiro, na mão', transaction_id: null }])
  })

  it('desligar desaprende o nome: outra compra no mesmo lugar não abate a dívida', async () => {
    const a = await divida('Ana')
    const item = await conta('Amigo', 200, a.id, { match: [] })
    const errado = await pix(190, 'Mercado Bom Preco')
    await link(errado.id, item.id)
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([190])
    await link(errado.id, null)
    expect((await getPlanItem(db, item.id))!.match).toEqual([])
    await pix(180, 'Mercado Bom Preco')
    expect(await payDebtsFromPlan(db)).toEqual([])
    expect(await pays(a.id)).toEqual([])
  })

  it('desligar e abater ao mesmo tempo não deixa pagamento solto', async () => {
    const a = await divida('Ana')
    await conta('Pix do mês', 200, a.id)
    const t = await pix(200)
    await Promise.all([payDebtsFromPlan(db), link(t.id, null), payDebtsFromPlan(db)])
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([])
  })

  it('apagar o pagamento em Dívidas não deixa o mesmo Pix voltar', async () => {
    const a = await divida('Ana')
    await conta('Pix do mês', 200, a.id)
    await pix(200)
    await payDebtsFromPlan(db)
    const [p] = (await getDebt(db, a.id))!.payments
    await deleteDebtPayment(db, a.id, p.id)
    expect(await payDebtsFromPlan(db)).toEqual([])
  })

  it('lançamento ligado a um mês mais antigo também abate', async () => {
    const a = await divida('Ana')
    const old = addMonths(month, -4)
    const item = await conta('Amigo', 200, a.id, { from_month: old })
    const [t] = [await pix(200, 'Pix enviado', `${old}-15`), await pix(200, 'Pix para Beatriz Lima Rocha', `${addMonths(month, -3)}-15`)]
    await setPlanLink(db, { transaction_id: t.id, item_id: item.id, month: old })
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([200])
  })

  it('fechei por menos e o Pix chega depois: abate só o que saiu', async () => {
    const a = await divida('Ana')
    const item = await conta('Amigo', 200, a.id)
    await addDebtPayment(db, a.id, { amount: 150, date: today })
    await setPlanMark(db, { item_id: item.id, month, state: 'pago', amount: 150, date: today })
    await pix(150)
    expect(await payDebtsFromPlan(db)).toEqual([])
    expect(await pays(a.id)).toEqual([150])
  })

  it('trocar a dívida não mexe no que foi pago em meses anteriores nem no que anotei na mão', async () => {
    const [a, b] = [await divida('Ana', 400), await divida('Bia')]
    const before = addMonths(month, -1)
    const item = await conta('Pix do mês', 200, a.id, { from_month: before })
    await pix(200, undefined, `${before}-12`)
    await payDebtsFromPlan(db)
    await addDebtPayment(db, a.id, { amount: 200, date: today, note: 'minha nota' })
    await pix(200)
    await payDebtsFromPlan(db)
    await updatePlanItem(db, item.id, { debt_id: b.id })
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([200, 200])
    expect(await pays(b.id)).toEqual([])
  })

  it('conta com valor dividido e pagamento na virada: rodar de novo não muda nada', async () => {
    const a = await divida('Ana', 500)
    const before = addMonths(month, -1)
    await conta('Metade', 200, a.id, { match_amount: 400, from_month: before })
    await pix(400, undefined, `${before}-05`)
    await pix(400, undefined, `${before}-28`)
    await payDebtsFromPlan(db)
    const first = await pays(a.id)
    for (let i = 0; i < 3; i++) expect(await payDebtsFromPlan(db)).toEqual([])
    expect(await pays(a.id)).toEqual(first)
  })

  it('o que a conta deixou de reconhecer sai da dívida: Pix mais certo, nome tirado, outra natureza', async () => {
    const a = await divida('Ana')
    const item = await conta('Amigo', 200, a.id)
    await pix(190)
    await payDebtsFromPlan(db)
    const certo = await pix(200)
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([200])
    await updateTransaction(db, certo.id, { nature: 'investimento' })
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([190])
    await updatePlanItem(db, item.id, { match: [] })
    await payDebtsFromPlan(db)
    expect(await pays(a.id)).toEqual([])
  })

  it('anotei o total e o banco trouxe em dois Pix, um por vez: abate uma vez', async () => {
    const a = await divida('Ana')
    await conta('Amigo', 300, a.id)
    await addDebtPayment(db, a.id, { amount: 300, date: today })
    for (let i = 0; i < 2; i++) {
      await pix(150)
      expect(await payDebtsFromPlan(db)).toEqual([])
    }
    expect(await pays(a.id)).toEqual([300])
  })

  it('anotei depois que o banco já tinha trazido: fica só o meu', async () => {
    const a = await divida('Ana')
    await conta('Amigo', 200, a.id)
    await pix(200)
    await payDebtsFromPlan(db)
    await addDebtPayment(db, a.id, { amount: 200, date: today, note: 'fui eu' })
    await payDebtsFromPlan(db)
    expect((await getDebt(db, a.id))!.payments).toMatchObject([{ amount: 200, note: 'fui eu', auto: false }])
  })

  it('apagar em Dívidas também desaprende; outro lançamento ligado com o mesmo nome segura o nome', async () => {
    const a = await divida('Ana')
    const item = await conta('Amigo', 200, a.id, { match: [] })
    const [x, y] = [await pix(90, 'Pix para Pedro Costa'), await pix(110, 'Pix para Pedro Costa')]
    await link(x.id, item.id)
    await link(y.id, item.id)
    await payDebtsFromPlan(db)
    expect((await pays(a.id)).sort()).toEqual([110, 90])
    const of = async (id: string) => (await getDebt(db, a.id))!.payments.find((p) => p.transaction_id === id)!.id
    await deleteDebtPayment(db, a.id, await of(x.id))
    expect((await getPlanItem(db, item.id))!.match).toEqual(['PEDRO COSTA'])
    await deleteDebtPayment(db, a.id, await of(y.id))
    expect((await getPlanItem(db, item.id))!.match).toEqual([])
    expect(await payDebtsFromPlan(db)).toEqual([])
  })

  it('sequências sorteadas: estável, sem passar da dívida e sem mexer no que é anotado na mão', async () => {
    let seed = 20261222
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * n)
    }
    const pick = <T,>(list: T[]) => list[rnd(list.length)]
    const dates = [`${addMonths(month, -1)}-05`, `${addMonths(month, -1)}-28`, `${month}-01`, today]
    for (let round = 0; round < 12; round++) {
      for (const table of [planItems, debts, transactions]) await db.delete(table)
      const ds = [await divida('Ana', pick([300, 500, 900])), await divida('Bia', 600)]
      const items = [await conta('Um', pick([100, 200]), ds[0].id, { from_month: addMonths(month, -1), moment: 'salario' }), await conta('Dois', pick([110, 200]), pick([ds[0].id, ds[1].id, null]), { from_month: pick([addMonths(month, -1), month]) })]
      const txs: string[] = []
      const hand = new Map<string, number>()
      for (let step = 0; step < 10; step++) {
        const act = rnd(9)
        if (act <= 2) txs.push((await pix(pick([100, 110, 190, 200, 210, 310, 400]), pick(['Pix para Beatriz Lima Rocha', 'Pix enviado', 'Pix para Loja Y']), pick(dates))).id)
        else if (act === 3) {
          // a tela não deixa anotar mais do que falta
          const [d, amount] = [pick(ds), pick([100, 150, 200])]
          if ((await pays(d.id)).reduce((x, y) => x + y, amount) > d.total) continue
          const p = await addDebtPayment(db, d.id, { amount, date: pick(dates) })
          hand.set(p!.id, p!.amount)
        } else if (act === 4 && txs.length) await link(pick(txs), pick([items[0].id, items[1].id, null]))
        else if (act === 5) await updatePlanItem(db, pick(items).id, { debt_id: pick([ds[0].id, ds[1].id, null]) })
        else if (act === 6 && txs.length) await updateTransaction(db, pick(txs), pick([{ amount: 200 }, { nature: 'ignorada' as const }, { nature: 'comum' as const }, { date: pick(dates) }]))
        else if (act === 7) await setPlanMark(db, { item_id: pick(items).id, month, state: pick(['pago', 'pulado', null] as const), amount: pick([null, 150]) })
        else if (act === 8 && txs.length) await deleteTransaction(db, txs.splice(rnd(txs.length), 1)[0])
        await payDebtsFromPlan(db)
        const rows = await db.select().from(debtPayments)
        const where = `rodada ${round}, passo ${step}, ação ${act}`
        expect(await payDebtsFromPlan(db), where).toEqual([])
        expect(await db.select().from(debtPayments), where).toEqual(rows)
        for (const [id, amount] of Array.from(hand)) expect(rows.find((r) => r.id === id)?.amount_cents, where).toBe(amount * 100)
        for (const d of ds) {
          const [auto, byHand] = [true, false].map((k) => rows.filter((r) => r.debt_id === d.id && r.auto === k).reduce((s, r) => s + r.amount_cents, 0))
          expect(auto + byHand, where).toBeLessThanOrEqual(d.total * 100)
        }
      }
    }
  })

  it('desconectar o banco com os lançamentos não desfaz o que já foi pago', async () => {
    const a = await divida('Ana')
    await conta('Pix do mês', 200, a.id)
    await db.insert(bankItems).values({ item_id: 'item-x', name: 'Banco X', status: 'ok' })
    const [acc] = await db.insert(accounts).values({ item_id: 'item-x', external_id: 'acc-x', bank_name: 'Banco X', name: 'Conta', type: 'BANK' }).returning()
    const t = await pix(200)
    await db.update(transactions).set({ source: 'pluggy', account_id: acc.id }).where(eq(transactions.id, t.id))
    await payDebtsFromPlan(db)
    expect((await db.select().from(debtPayments)).map((p) => p.auto)).toEqual([true])
    await removeBank(db, 'item-x', true)
    expect(await payDebtsFromPlan(db)).toEqual([])
    expect(await pays(a.id)).toEqual([200])
  })
})
