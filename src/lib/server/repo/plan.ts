import { and, asc, eq, isNotNull, ne } from 'drizzle-orm'
import type { DebtPayment, Plan, PlanItem, PlanItemInput, PlanLink, PlanMark } from '@/types/finance'
import { addMonths, monthKey, todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import { mergePaid, paymentMonth, planKeys, planMonth, runsIn, type Paid } from '@/lib/domain/plan'
import type { Db } from '../db/client'
import { accounts, debtPayments, planItems, planLinks, planMarks } from '../db/schema'
import { planLocked } from '../plan-lock'
import { listDebts, toPayment } from './debts'
import { getTransaction, listRecentTransactions } from './transactions'

type ItemRow = typeof planItems.$inferSelect
type PaymentRow = typeof debtPayments.$inferSelect

const reais = (v: number | null) => (v === null ? null : fromCents(v))

function toItem(r: ItemRow): PlanItem {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    amount: fromCents(r.amount_cents),
    moment: r.moment,
    match: r.match,
    match_amount: reais(r.match_cents),
    varies: r.varies,
    from_month: r.from_month,
    until_month: r.until_month,
    debt_id: r.debt_id,
  }
}

export async function getPlan(db: Db): Promise<Plan> {
  const [items, links, marks] = await Promise.all([
    db.select().from(planItems).orderBy(asc(planItems.created_at), asc(planItems.id)),
    db.select().from(planLinks),
    db.select().from(planMarks),
  ])
  return {
    items: items.map(toItem),
    links: links.map(({ transaction_id, item_id, month }) => ({ transaction_id, item_id, month })),
    marks: marks.map(({ amount_cents, ...m }) => ({ ...m, amount: reais(amount_cents) })),
  }
}

export async function getPlanItem(db: Db, id: string): Promise<PlanItem | null> {
  const [row] = await db.select().from(planItems).where(eq(planItems.id, id))
  return row ? toItem(row) : null
}

function toRow(p: Partial<PlanItemInput>): Partial<typeof planItems.$inferInsert> {
  const { amount, match_amount, ...rest } = p
  const row: Partial<typeof planItems.$inferInsert> = { ...rest }
  if (amount !== undefined) row.amount_cents = toCents(amount)
  if (match_amount !== undefined) row.match_cents = match_amount === null ? null : toCents(match_amount)
  return row
}

export async function createPlanItem(db: Db, input: PlanItemInput): Promise<PlanItem> {
  const values = { from_month: monthKey(todayBR()), ...toRow(input) } as typeof planItems.$inferInsert
  const [row] = await db.insert(planItems).values(values).returning()
  return toItem(row)
}

export async function updatePlanItem(db: Db, id: string, patch: Partial<PlanItemInput>): Promise<PlanItem | null> {
  const set = toRow(patch)
  if (Object.keys(set).length > 0) await db.update(planItems).set(set).where(eq(planItems.id, id))
  return getPlanItem(db, id)
}

export async function deletePlanItem(db: Db, id: string): Promise<boolean> {
  const rows = await db.delete(planItems).where(eq(planItems.id, id)).returning({ id: planItems.id })
  return rows.length > 0
}

// state null = tira a marcação do mês
export async function setPlanMark(db: Db, m: { item_id: string; month: string; state: PlanMark['state'] | null; amount?: number | null; date?: string | null }): Promise<void> {
  if (m.state === null) {
    await db.delete(planMarks).where(and(eq(planMarks.item_id, m.item_id), eq(planMarks.month, m.month)))
    return
  }
  const set = { state: m.state, amount_cents: m.amount == null ? null : toCents(m.amount), date: m.date ?? null }
  await db
    .insert(planMarks)
    .values({ item_id: m.item_id, month: m.month, ...set })
    .onConflictDoUpdate({ target: [planMarks.item_id, planMarks.month], set })
}

const MAX_KEYS = 12

// Tira da conta o nome aprendido com este lançamento, a não ser que outro ligado a ela tenha o mesmo
async function unlearn(t: Db, link: typeof planLinks.$inferSelect): Promise<void> {
  const item = link.item_id && link.learned ? await getPlanItem(t, link.item_id) : null
  if (!item) return
  for (const other of await t.select().from(planLinks).where(and(eq(planLinks.item_id, item.id), ne(planLinks.transaction_id, link.transaction_id)))) {
    const tx = await getTransaction(t, other.transaction_id)
    if (!tx || !planKeys(tx).includes(link.learned!)) continue
    await t.update(planLinks).set({ learned: link.learned }).where(eq(planLinks.transaction_id, other.transaction_id))
    return
  }
  await t.update(planItems).set({ match: item.match.filter((k) => k !== link.learned) }).where(eq(planItems.id, item.id))
}

async function linkIn(t: Db, link: PlanLink): Promise<void> {
  const [before] = await t.select().from(planLinks).where(eq(planLinks.transaction_id, link.transaction_id))
  const same = before && before.item_id === link.item_id
  if (before && !same) await unlearn(t, before)
  const item = link.item_id ? await getPlanItem(t, link.item_id) : null
  const tx = item ? await getTransaction(t, link.transaction_id) : null
  const key = tx ? planKeys(tx)[0] : undefined
  let learned = same ? before.learned : null
  if (item && key && !item.match.includes(key)) {
    await t.update(planItems).set({ match: [...item.match, key].slice(-MAX_KEYS) }).where(eq(planItems.id, item.id))
    learned = key
  }
  const set = { item_id: link.item_id, month: link.item_id ? link.month : null, learned }
  await t.insert(planLinks).values({ transaction_id: link.transaction_id, ...set }).onConflictDoUpdate({ target: planLinks.transaction_id, set })

  // deixou de ser desta dívida: sai o que o plano anotou; o que foi anotado na mão fica, só perde o vínculo
  for (const p of await t.select().from(debtPayments).where(eq(debtPayments.transaction_id, link.transaction_id))) {
    if (p.debt_id === item?.debt_id) continue
    if (p.auto) await t.delete(debtPayments).where(eq(debtPayments.id, p.id))
    else await t.update(debtPayments).set({ transaction_id: null }).where(eq(debtPayments.id, p.id))
  }
}

// Liga um lançamento a uma conta (ou a nenhuma) e aprende o nome de quem recebeu, para reconhecer sozinho no mês seguinte.
export async function setPlanLink(db: Db, link: PlanLink): Promise<void> {
  await planLocked(db, (t) => linkIn(t, link))
}

// Apagar um pagamento que veio do extrato também desliga o lançamento: senão o plano reconheceria o mesmo Pix de novo.
export async function deleteDebtPayment(db: Db, debtId: string, paymentId: string): Promise<DebtPayment | null> {
  return planLocked(db, async (t) => {
    const [row] = await t
      .delete(debtPayments)
      .where(and(eq(debtPayments.debt_id, debtId), eq(debtPayments.id, paymentId)))
      .returning()
    if (row?.transaction_id) await linkIn(t, { transaction_id: row.transaction_id, item_id: null, month: null })
    return row ? toPayment(row) : null
  })
}

export interface PlanDebtChange {
  debt_id: string
  name: string
  amount: number
  change: 'pago' | 'corrigido' | 'tirado'
}

// O pagamento que o plano reconheceu também abate a dívida ligada à conta. Para cada mês e dívida, calcula o que
// deveria estar abatido e acerta só a diferença: pode rodar quantas vezes for. O que foi anotado na mão nunca muda
// de valor nem sai; no máximo é amarrado ao lançamento que é o mesmo pagamento (ver `mergePaid`).
export async function payDebtsFromPlan(db: Db, today: string = todayBR()): Promise<PlanDebtChange[]> {
  const [some] = await db.select({ id: planItems.id }).from(planItems).where(isNotNull(planItems.debt_id)).limit(1)
  if (!some) return []
  return planLocked(db, async (t) => {
    const plan = await getPlan(t)
    const txs = await listRecentTransactions(t, today)
    const debts = await listDebts(t)
    const cards = new Set((await t.select({ id: accounts.id }).from(accounts).where(eq(accounts.type, 'CREDIT'))).map((c) => c.id))
    // pendente ainda pode ser desfeito pelo banco: abate quando for confirmado
    const settled = new Set(txs.filter((x) => x.status === 'pago').map((x) => x.id))
    let rows = await t.select().from(debtPayments).orderBy(asc(debtPayments.date), asc(debtPayments.id))
    let out: PlanDebtChange[] = []

    let dirty = false
    const save = async (r: PaymentRow, set: Partial<PaymentRow>) => {
      dirty = true
      await t.update(debtPayments).set(set).where(eq(debtPayments.id, r.id))
      Object.assign(r, set)
    }
    const nameOf = (id: string) => debts.find((d) => d.id === id)!.name
    const note = (debt_id: string, cents: number, change: PlanDebtChange['change']) => {
      // saiu e voltou igual (mudou de mês ou de id): não é novidade
      const back = change === 'pago' ? out.find((x) => x.change === 'tirado' && x.debt_id === debt_id && toCents(x.amount) === cents) : undefined
      if (back) out = out.filter((x) => x !== back)
      else out.push({ debt_id, name: nameOf(debt_id), amount: fromCents(cents), change })
    }
    const drop = async (r: PaymentRow) => {
      dirty = true
      await t.delete(debtPayments).where(eq(debtPayments.id, r.id))
      rows = rows.filter((x) => x !== r)
      note(r.debt_id, r.amount_cents, 'tirado')
    }

    const current = monthKey(today)
    const recent = [addMonths(current, -1), current]
    // em outro mês (mais antigo, ou o próximo) só vale o que o dono ligou
    const linked = new Map(plan.links.filter((l) => l.item_id && l.month).map((l) => [l.transaction_id, l.month!]))
    const hasBill = (debtId: string, month: string) =>
      plan.items.some((i) => i.debt_id === debtId && i.kind === 'conta' && runsIn(i, month) && !plan.marks.some((m) => m.item_id === i.id && m.month === month && m.state === 'pulado'))
    const settle = async (month: string) => {
      const whole = recent.includes(month)
      // o que já foi abatido nos meses anteriores muda o que falta neste
      const now = debts.map((d) => ({ ...d, payments: rows.filter((r) => r.debt_id === d.id).map(toPayment) }))
      const bills = planMonth({ plan, txs, debts: now, cards, today }, month).sides.flatMap((s) => s.bills.filter((l) => l.item.debt_id && l.state !== 'pulado'))
      // dívida sem conta neste mês (ou com a conta fora dele) fica como está
      const wants = new Map<string, Paid[]>()
      for (const d of debts) if (hasBill(d.id, month)) wants.set(d.id, [])
      for (const l of bills) {
        const list = wants.get(l.item.debt_id!)!
        for (const p of l.payments) {
          if (!p.transaction_id || !settled.has(p.transaction_id) || !(whole || linked.get(p.transaction_id) === month)) continue
          const same = list.find((x) => x.id === p.transaction_id)
          if (same) same.cents += toCents(p.amount)
          else list.push({ id: p.transaction_id, cents: toCents(p.amount), date: p.date })
        }
      }
      const wanted = (debtId: string, tx: string) => Boolean(wants.get(debtId)?.some((w) => w.id === tx))
      // a conta mudou de dívida: o que o plano anotou neste mês sai da antiga; o de antes fica onde foi pago
      const moved = (r: PaymentRow) => Boolean(r.transaction_id) && !wanted(r.debt_id, r.transaction_id!) && Array.from(wants.keys()).some((d) => wanted(d, r.transaction_id!))
      if (month === current) for (const r of rows.filter((x) => x.auto && paymentMonth(x) === month && moved(x))) await drop(r)

      for (const [debtId, all] of Array.from(wants)) {
        const ofDebt = () => rows.filter((r) => r.debt_id === debtId)
        // já pagou outra dívida (de antes, ou anotado na mão): não paga esta também
        const seen = all.filter((w) => !rows.some((r) => r.transaction_id === w.id && r.debt_id !== debtId && !wanted(r.debt_id, w.id)))
        for (const r of ofDebt()) if (seen.some((w) => w.id === r.transaction_id) && paymentMonth(r) !== month) await save(r, { month })

        const tied = new Set(ofDebt().filter((r) => !r.auto && seen.some((w) => w.id === r.transaction_id)).map((r) => r.transaction_id!))
        const expected = bills.filter((l) => l.item.debt_id === debtId).reduce((x, l) => x + toCents(l.expected), 0) - seen.filter((w) => tied.has(w.id)).reduce((x, w) => x + w.cents, 0)
        const noted = ofDebt().filter((r) => !r.auto && paymentMonth(r) === month && !(r.transaction_id && tied.has(r.transaction_id)))
        const { twins, bank } = mergePaid(expected, seen.filter((w) => !tied.has(w.id)), noted.map((r) => ({ id: r.id, cents: r.amount_cents, date: r.date })))

        if (whole) for (const r of ofDebt()) if (r.auto && paymentMonth(r) === month && !(r.transaction_id && bank.get(r.transaction_id)) && !moved(r)) await drop(r)
        for (const [id, transaction_id] of Array.from(twins)) await save(rows.find((r) => r.id === id)!, { transaction_id, month })
        // nunca mais do que falta na dívida; o que é deste mês ou será recalculado num mês seguinte fica de fora da conta
        const later = (r: PaymentRow) => paymentMonth(r) > month && recent.includes(paymentMonth(r)) && hasBill(debtId, paymentMonth(r))
        const fixed = ofDebt().filter((r) => !r.auto || !(later(r) || (paymentMonth(r) === month && bank.has(r.transaction_id ?? ''))))
        let left = toCents(debts.find((d) => d.id === debtId)!.total) - fixed.reduce((x, r) => x + r.amount_cents, 0)
        for (const w of seen) {
          const target = bank.get(w.id)
          if (!target) continue
          const row = ofDebt().find((r) => r.transaction_id === w.id)
          const cents = Math.min(left, target)
          left -= Math.max(0, cents)
          if (cents <= 0) {
            if (row) await drop(row)
            continue
          }
          if (!row) {
            dirty = true
            rows.push((await t.insert(debtPayments).values({ debt_id: debtId, amount_cents: cents, date: w.date, transaction_id: w.id, auto: true, month }).returning())[0])
            note(debtId, cents, 'pago')
          } else if (row.amount_cents !== cents || row.date !== w.date) {
            const changed = row.amount_cents !== cents
            await save(row, { amount_cents: cents, date: w.date })
            if (changed) note(debtId, cents, 'corrigido')
          }
        }
      }
    }
    // um lançamento que muda de mês e de dívida ao mesmo tempo só assenta na segunda volta
    const months = Array.from(new Set([...recent, ...Array.from(linked.values())])).sort()
    for (let pass = 0; pass < 4 && (pass === 0 || dirty); pass++) {
      dirty = false
      for (const month of months) await settle(month)
    }
    return out
  })
}
