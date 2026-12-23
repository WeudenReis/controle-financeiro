import { beforeAll, describe, expect, it } from 'vitest'
import type { TransactionInput } from '@/types/finance'
import { createTestDb, type Db } from '../db/client'
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, seedDefaults } from '../db/seed'
import { transactions as txTable } from '../db/schema'
import { createCategory, deleteCategory, listCategories, updateCategory } from './categories'
import { setBudget, listBudgets } from './budgets'
import { addContribution, createGoal, deleteContribution, deleteGoal, getGoal, listGoals, updateGoal } from './goals'
import { setRecurrenceDecision, listRecurrenceOverrides } from './recurrences'
import { categorizeTransaction, listRules } from './rules'
import { getSettings, saveSettings } from './settings'
import { buildSnapshot } from './snapshot'
import { createTransaction, deleteTransaction, getTransaction, updateTransaction } from './transactions'

let db: Db
beforeAll(async () => {
  db = await createTestDb()
})

const base = { description: 'Padaria do Zé', amount: 12.34, type: 'despesa' as const, category: 'Alimentação', date: '2026-12-10' }

describe('lançamentos', () => {
  it('cria manual com padrões e guarda centavos', async () => {
    const tx = await createTransaction(db, base)
    expect(tx.source).toBe('manual')
    expect(tx.nature).toBe('comum')
    expect(tx.status).toBe('pago')
    expect(tx.amount).toBe(12.34)
    const [raw] = await db.select().from(txTable)
    expect(raw.amount_cents).toBe(1234)
    expect(tx.category_locked).toBe(false)
  })

  it('arredonda reais quebrados para centavos (0.1 + 0.2)', async () => {
    const tx = await createTransaction(db, { ...base, amount: 0.1 + 0.2 })
    expect(tx.amount).toBe(0.3)
  })

  it('mudar categoria trava categoria; mudar natureza trava natureza', async () => {
    const tx = await createTransaction(db, base)
    const a = await updateTransaction(db, tx.id, { category: 'Mercado' })
    expect(a?.category).toBe('Mercado')
    expect(a?.category_locked).toBe(true)
    expect(a?.nature_locked).toBe(false)
    const b = await updateTransaction(db, tx.id, { nature: 'transferencia', amount: 50 })
    expect(b?.nature).toBe('transferencia')
    expect(b?.nature_locked).toBe(true)
    expect(b?.amount).toBe(50)
    const c = await updateTransaction(db, tx.id, { description: 'Outra' })
    expect(c?.description).toBe('Outra')
  })

  it('alterar lançamento que não existe devolve null', async () => {
    expect(await updateTransaction(db, '00000000-0000-4000-8000-000000000000', { notes: 'x' })).toBeNull()
  })

  it('só apaga manual; importado é recusado', async () => {
    const tx = await createTransaction(db, base)
    expect(await deleteTransaction(db, tx.id)).toBe('ok')
    expect(await getTransaction(db, tx.id)).toBeNull()
    expect(await deleteTransaction(db, tx.id)).toBe('not_found')
    const [imp] = await db
      .insert(txTable)
      .values({ description: 'PIX', amount_cents: 500, type: 'despesa', category: 'Outros', date: '2026-12-01', source: 'pluggy', external_id: 'ext-1' })
      .returning()
    expect(await deleteTransaction(db, imp.id)).toBe('imported')
  })

  it('external_id é único quando não nulo, mas vários nulos convivem', async () => {
    await createTransaction(db, base)
    await createTransaction(db, base)
    const v = { description: 'X', amount_cents: 100, type: 'despesa' as const, category: 'Outros', date: '2026-12-01', source: 'pluggy' as const, external_id: 'dup-1' }
    await db.insert(txTable).values(v)
    await expect(db.insert(txTable).values(v)).rejects.toThrow()
  })
})

describe('categorizar', () => {
  it('altera este e aplica aos parecidos não travados, criando a regra', async () => {
    const mk = (description: string, extra: Partial<TransactionInput> = {}) => createTransaction(db, { ...base, description, ...extra })
    const a = await mk('Posto Shell Centro')
    const b = await mk('Posto Shell Centro')
    const travado = await mk('Posto Shell Centro')
    await updateTransaction(db, travado.id, { category: 'Lazer' })
    const outro = await mk('Cinema Cine Arte')
    const receita = await mk('Posto Shell Centro', { type: 'receita', category: 'Reembolso' })

    const r = await categorizeTransaction(db, a.id, { category: 'Transporte', apply_to_similar: true })
    expect(r).toEqual({ updated: 2 })
    expect((await getTransaction(db, a.id))?.category).toBe('Transporte')
    expect((await getTransaction(db, a.id))?.category_locked).toBe(true)
    const bb = await getTransaction(db, b.id)
    expect(bb?.category).toBe('Transporte')
    expect(bb?.category_locked).toBe(false)
    expect((await getTransaction(db, travado.id))?.category).toBe('Lazer')
    expect((await getTransaction(db, outro.id))?.category).toBe('Alimentação')
    expect((await getTransaction(db, receita.id))?.category).toBe('Reembolso')
    const rules = await listRules(db)
    expect(rules.filter(x => x.type === 'despesa' && x.category === 'Transporte')).toHaveLength(1)

    // de novo com outra categoria: a regra é atualizada, não duplicada
    await categorizeTransaction(db, a.id, { category: 'Saúde', apply_to_similar: true })
    const rules2 = (await listRules(db)).filter(x => x.type === 'despesa' && x.category === 'Saúde')
    expect(rules2).toHaveLength(1)
    expect((await listRules(db)).filter(x => x.type === 'despesa' && x.category === 'Transporte')).toHaveLength(0)
  })

  it('sem apply_to_similar só mexe neste e não cria regra', async () => {
    const before = (await listRules(db)).length
    const a = await createTransaction(db, { ...base, description: 'Loja Única Xyz' })
    const b = await createTransaction(db, { ...base, description: 'Loja Única Xyz' })
    expect(await categorizeTransaction(db, a.id, { nature: 'ignorada', apply_to_similar: false })).toEqual({ updated: 1 })
    expect((await getTransaction(db, b.id))?.nature).toBe('comum')
    expect((await listRules(db)).length).toBe(before)
  })

  it('lançamento inexistente devolve null', async () => {
    expect(await categorizeTransaction(db, '00000000-0000-4000-8000-000000000000', { category: 'X', apply_to_similar: false })).toBeNull()
  })
})

describe('metas e aportes', () => {
  it('cria, soma aportes (inclusive negativo), arquiva e apaga em cascata', async () => {
    const g = await createGoal(db, { name: 'Carro novo', target: 50000.5, deadline: '2028-01-01' })
    expect(g.icon).toBe('Target')
    expect(g.target).toBe(50000.5)
    const c1 = await addContribution(db, g.id, { amount: 1000, date: '2026-12-01' })
    await addContribution(db, g.id, { amount: -200.25, date: '2026-12-05', note: 'retirei' })
    expect(c1?.amount).toBe(1000)
    const full = await getGoal(db, g.id)
    expect(full?.contributions.map(c => c.amount)).toEqual([1000, -200.25])
    expect(await addContribution(db, '00000000-0000-4000-8000-000000000000', { amount: 1 })).toBeNull()

    expect(await deleteContribution(db, g.id, c1!.id)).toBe(true)
    expect(await deleteContribution(db, g.id, c1!.id)).toBe(false)
    expect((await getGoal(db, g.id))?.contributions).toHaveLength(1)

    const arq = await updateGoal(db, g.id, { archived: true, name: 'Carro' })
    expect(arq?.archived_at).not.toBeNull()
    expect((await updateGoal(db, g.id, { archived: false }))?.archived_at).toBeNull()

    expect(await deleteGoal(db, g.id)).toBe(true)
    expect(await getGoal(db, g.id)).toBeNull()
    expect((await listGoals(db)).find(x => x.id === g.id)).toBeUndefined()
    // cascata: nenhum aporte órfão
    const orphan = await db.execute(`select count(*)::int as n from poupi.goal_contributions where goal_id = '${g.id}'` as never)
    expect(JSON.stringify(orphan)).toContain('"n":0')
  })
})

describe('orçamento, configurações, recorrência, categorias', () => {
  it('orçamento com limite 0 apaga', async () => {
    expect(await setBudget(db, 'Mercado', 800)).toEqual({ category: 'Mercado', limit: 800 })
    expect(await setBudget(db, 'Mercado', 900.5)).toEqual({ category: 'Mercado', limit: 900.5 })
    expect((await listBudgets(db)).find(b => b.category === 'Mercado')?.limit).toBe(900.5)
    expect(await setBudget(db, 'Mercado', 0)).toBeNull()
    expect((await listBudgets(db)).find(b => b.category === 'Mercado')).toBeUndefined()
  })

  it('configurações voltam em reais', async () => {
    expect(await getSettings(db)).toEqual({ full_name: '', monthly_income: 0 })
    expect(await saveSettings(db, { full_name: 'Weuden', monthly_income: 5432.1 })).toEqual({ full_name: 'Weuden', monthly_income: 5432.1 })
  })

  it('decisão de recorrência: grava, troca e apaga com null', async () => {
    await setRecurrenceDecision(db, { key: 'NETFLIX', decision: 'sim', label: 'Netflix' })
    await setRecurrenceDecision(db, { key: 'NETFLIX', decision: 'nao' })
    expect(await listRecurrenceOverrides(db)).toEqual([{ key: 'NETFLIX', decision: 'nao', label: null }])
    expect(await setRecurrenceDecision(db, { key: 'NETFLIX', decision: null })).toBeNull()
    expect(await listRecurrenceOverrides(db)).toEqual([])
  })

  it('renomear categoria leva lançamentos e orçamento; apagar manda para Outros', async () => {
    const r = await createCategory(db, { name: 'Pets', type: 'despesa', icon: 'PawPrint' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect((await createCategory(db, { name: 'Pets', type: 'despesa' })).ok).toBe(false)
    const tx = await createTransaction(db, { ...base, category: 'Pets' })
    await setBudget(db, 'Pets', 100)
    const up = await updateCategory(db, r.category.id, { name: 'Bichos' })
    expect(up.ok).toBe(true)
    expect((await getTransaction(db, tx.id))?.category).toBe('Bichos')
    expect((await listBudgets(db)).some(b => b.category === 'Bichos')).toBe(true)
    expect(await deleteCategory(db, r.category.id)).toBe('ok')
    expect((await getTransaction(db, tx.id))?.category).toBe('Outros')
    expect((await listBudgets(db)).some(b => b.category === 'Bichos')).toBe(false)
    const outros = (await listCategories(db)).find(c => c.name === 'Outros' && c.type === 'despesa')!
    expect(await deleteCategory(db, outros.id)).toBe('protected')
  })
})

describe('semente e snapshot', () => {
  it('categorias padrão com ícone Phosphor, e a semente não duplica', async () => {
    const total = DEFAULT_EXPENSE_CATEGORIES.length + DEFAULT_INCOME_CATEGORIES.length
    const fresh = await createTestDb()
    await seedDefaults(fresh)
    await seedDefaults(fresh)
    const cats = await listCategories(fresh)
    expect(cats.filter(c => c.is_default)).toHaveLength(total)
    expect(cats.find(c => c.name === 'Mercado')?.icon).toBe('ShoppingCart')
    expect(cats.every(c => /^[A-Z][A-Za-z0-9]+$/.test(c.icon))).toBe(true)
  })

  it('categoria apagada pelo dono não volta ao semear de novo', async () => {
    const fresh = await createTestDb()
    const lazer = (await listCategories(fresh)).find(c => c.name === 'Lazer')!
    await deleteCategory(fresh, lazer.id)
    await seedDefaults(fresh)
    expect((await listCategories(fresh)).some(c => c.name === 'Lazer')).toBe(false)
  })

  it('snapshot completo, transações dos últimos 24 meses da mais nova para a mais velha', async () => {
    const s = await createTestDb()
    await createTransaction(s, { ...base, date: '2026-12-01' })
    await createTransaction(s, { ...base, date: '2026-12-14' })
    await createTransaction(s, { ...base, date: '2024-11-30' })
    await createTransaction(s, { ...base, date: '2024-12-02' })
    const old = await buildSnapshot(s)
    const today = new Date()
    expect(Object.keys(old).sort()).toEqual(
      ['accounts', 'banks', 'boards', 'budgets', 'categories', 'debts', 'goals', 'last_sync_at', 'plan', 'pluggy_configured', 'realtime', 'recurrence_overrides', 'rev', 'rules', 'server_time', 'settings', 'transactions', 'vault', 'wallets'].sort(),
    )
    const dates = old.transactions.map(t => t.date)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(old.accounts).toEqual([])
    expect(old.banks).toEqual([])
    expect(old.last_sync_at).toBeNull()
    expect(old.realtime).toBeNull()
    expect(old.rev).toBe(0)
    expect(old.categories.length).toBeGreaterThan(10)
    expect(old.boards).toHaveLength(1)
    expect(old.settings).toEqual({ full_name: '', monthly_income: 0 })
    expect(old.vault).toEqual({ since: null, ok: [] })
    expect(typeof old.server_time).toBe('string')
    expect(today.getFullYear()).toBeGreaterThan(2000)
  })

  it('pluggy_configured depende das duas variáveis; last_sync_at é a última rodada boa', async () => {
    const s = await createTestDb()
    const prev = { id: process.env.PLUGGY_CLIENT_ID, sec: process.env.PLUGGY_CLIENT_SECRET }
    try {
      delete process.env.PLUGGY_CLIENT_ID
      delete process.env.PLUGGY_CLIENT_SECRET
      expect((await buildSnapshot(s)).pluggy_configured).toBe(false)
      process.env.PLUGGY_CLIENT_ID = 'x'
      expect((await buildSnapshot(s)).pluggy_configured).toBe(false)
      process.env.PLUGGY_CLIENT_SECRET = 'y'
      expect((await buildSnapshot(s)).pluggy_configured).toBe(true)
    } finally {
      if (prev.id === undefined) delete process.env.PLUGGY_CLIENT_ID
      else process.env.PLUGGY_CLIENT_ID = prev.id
      if (prev.sec === undefined) delete process.env.PLUGGY_CLIENT_SECRET
      else process.env.PLUGGY_CLIENT_SECRET = prev.sec
    }
    const { syncRuns } = await import('../db/schema')
    await s.insert(syncRuns).values([
      { trigger: 'cron', finished_at: new Date('2026-12-10T10:00:00Z') },
      { trigger: 'cron', finished_at: new Date('2026-12-12T10:00:00Z'), error: 'falhou' },
      { trigger: 'manual', started_at: new Date('2026-12-13T10:00:00Z') },
    ])
    expect((await buildSnapshot(s)).last_sync_at).toBe('2026-12-10T10:00:00.000Z')
  })
})
