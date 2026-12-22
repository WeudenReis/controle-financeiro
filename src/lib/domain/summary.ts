// Resumo do mês, histórico e capacidade de poupar. Contas em centavos.
import type { Account, Transaction } from '@/types/finance'
import { addMonths, daysInMonth, monthKey, todayBR } from './dates'
import { fromCents, toCents } from './money'
import { outsideTransferIds } from './own-transfers'
import type { CategoryTotal, ExcludedBucket, MonthPoint, MonthSummary } from './types'

const r1 = (n: number) => Math.round(n * 10) / 10

function groupByMonth(txs: Transaction[]): Map<string, Transaction[]> {
  const map = new Map<string, Transaction[]>()
  for (const t of txs) {
    const m = monthKey(t.date)
    const list = map.get(m)
    if (list) list.push(t)
    else map.set(m, [t])
  }
  return map
}

const NO_CARDS: ReadonlySet<string> = new Set()

// Só dinheiro (centavos): o que entrou e saiu das contas, das carteiras e das mãos. Lançamento de cartão
// não mexe no saldo; a fatura paga mexe. É daqui que sai a sobra, para ela bater com o saldo de hoje.
// Pix para uma conta sua que o Poupi não vê também sai (e o que vem de lá entra): `own`.
interface Cash {
  received: number
  paid: number
  invoice: number
  ownIn: number
  ownOut: number
}

function cashOf(list: Transaction[], cards: ReadonlySet<string>, outside: ReadonlySet<string>): Cash {
  let received = 0
  let paid = 0
  let invoice = 0
  let ownIn = 0
  let ownOut = 0
  for (const t of list) {
    if (t.status === 'agendado' || (t.account_id && cards.has(t.account_id))) continue
    const c = toCents(t.amount)
    if (outside.has(t.id)) {
      if (t.type === 'receita') ownIn += c
      else ownOut += c
    } else if (t.nature === 'comum') {
      if (t.type === 'receita') received += c
      else paid += c
    } else if (t.nature === 'estorno') {
      paid -= c
    } else if (t.nature === 'fatura' && t.type === 'despesa') {
      paid += c
      invoice += c
    }
  }
  // estorno maior que o gasto do mês (compra de outro mês) é dinheiro que entrou
  if (paid < 0) {
    received -= paid
    paid = 0
  }
  return { received: received + ownIn, paid: paid + ownOut, invoice, ownIn, ownOut }
}

export interface DayFlow {
  date: string
  in: number
  out: number
}

// O mês dia a dia, na mesma conta do recebido e do pago do resumo: só dinheiro que mexeu no saldo.
// O estorno que no mês abate do gasto, num dia sem gasto é dinheiro que entrou: o saldo é o mesmo.
export function monthDays(txs: Transaction[], month: string, cards: ReadonlySet<string> = NO_CARDS): DayFlow[] {
  const outside = outsideTransferIds(txs, cards)
  const byDay = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (monthKey(t.date) !== month) continue
    const list = byDay.get(t.date)
    if (list) list.push(t)
    else byDay.set(t.date, [t])
  }
  return Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`
    const cash = cashOf(byDay.get(date) ?? [], cards, outside)
    return { date, in: fromCents(cash.received), out: fromCents(cash.paid) }
  })
}

// Até onde a escala dos dias vai. Um dia muito fora do comum (o do aluguel) deixaria os outros invisíveis:
// ele é cortado no alto, e a tela mostra o corte.
export function dayScale(days: DayFlow[]): number {
  const out = days.map((d) => d.out).filter((v) => v > 0).sort((a, b) => a - b)
  if (out.length === 0) return 0
  const usual = out[Math.floor((out.length - 1) * 0.75)]
  return Math.min(out[out.length - 1], usual * 2.5)
}

// Contas de cartão de crédito: não guardam dinheiro
export function cardIds(accounts: Pick<Account, 'id' | 'type'>[]): Set<string> {
  return new Set(accounts.filter((a) => a.type === 'CREDIT').map((a) => a.id))
}

// Recebido e gasto (centavos) de um mês: só natureza comum, sem agendado; estorno abate
function totalsOf(list: Transaction[]): { income: number; expenses: number; moved: boolean } {
  let income = 0
  let gross = 0
  let refunds = 0
  let moved = false
  for (const t of list) {
    if (t.status === 'agendado') continue
    const c = toCents(t.amount)
    if (t.nature === 'estorno') {
      refunds += c
      moved = true
    } else if (t.nature === 'comum') {
      moved = true
      if (t.type === 'receita') income += c
      else gross += c
    }
  }
  return { income, expenses: Math.max(0, gross - refunds), moved }
}

// Gasto líquido por categoria (centavos), com estorno abatendo
function categoryNet(list: Transaction[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of list) {
    if (t.status === 'agendado') continue
    const c = toCents(t.amount)
    if (t.nature === 'estorno') map.set(t.category, (map.get(t.category) ?? 0) - c)
    else if (t.nature === 'comum' && t.type === 'despesa') map.set(t.category, (map.get(t.category) ?? 0) + c)
  }
  return map
}

export function monthSummary(
  txs: Transaction[],
  month: string,
  recurringIds: Set<string> = new Set(),
  today: string = todayBR(),
  cards: ReadonlySet<string> = NO_CARDS,
): MonthSummary {
  const list = txs.filter((t) => monthKey(t.date) === month)

  let income = 0
  let gross = 0
  let refunds = 0
  let incomeRecurring = 0
  let fixed = 0
  let installments = 0
  let counted = 0
  let scheduledCents = 0
  let scheduledCount = 0
  const catMap = new Map<string, { cents: number; count: number }>()
  const incMap = new Map<string, { cents: number; count: number }>()
  const excl = new Map<string, { cents: number; count: number }>()
  const expenseTxs: Transaction[] = []

  const add = (map: Map<string, { cents: number; count: number }>, k: string, c: number, n = 1) => {
    const cur = map.get(k) ?? { cents: 0, count: 0 }
    cur.cents += c
    cur.count += n
    map.set(k, cur)
  }

  for (const t of list) {
    const c = toCents(t.amount)
    if (t.status === 'agendado') {
      if (t.nature === 'comum' && t.type === 'despesa') {
        scheduledCents += c
        scheduledCount++
      }
      continue
    }
    if (t.nature === 'estorno') {
      refunds += c
      add(catMap, t.category, -c, 0)
      continue
    }
    if (t.nature !== 'comum') {
      add(excl, t.nature, c)
      continue
    }
    counted++
    if (t.type === 'receita') {
      income += c
      if (recurringIds.has(t.id)) incomeRecurring += c
      add(incMap, t.category, c)
    } else {
      gross += c
      expenseTxs.push(t)
      add(catMap, t.category, c)
      if (recurringIds.has(t.id)) fixed += c
      else if ((t.installment_total ?? 0) > 1) installments += c
    }
  }

  const expenses = Math.max(0, gross - refunds)
  const variable = Math.max(0, expenses - fixed - installments)
  const cash = cashOf(list, cards, outsideTransferIds(txs, cards))
  const leftover = cash.received - cash.paid

  // Média dos até 3 meses anteriores COM movimento
  const byMonth = groupByMonth(txs)
  const prevMaps: Map<string, number>[] = []
  for (let i = 1; i <= 3; i++) {
    const prev = byMonth.get(addMonths(month, -i))
    if (prev && totalsOf(prev).moved) prevMaps.push(categoryNet(prev))
  }

  const positive = Array.from(catMap.entries()).filter(([, v]) => v.cents > 0)
  const catTotal = positive.reduce((s, [, v]) => s + v.cents, 0)
  const byCategory: CategoryTotal[] = positive
    .map(([name, v]) => {
      let average3m: number | null = null
      let deltaPct: number | null = null
      if (prevMaps.length > 0) {
        const avgCents = Math.round(prevMaps.reduce((s, m) => s + (m.get(name) ?? 0), 0) / prevMaps.length)
        average3m = fromCents(avgCents)
        if (avgCents > 0) deltaPct = r1(((v.cents - avgCents) / avgCents) * 100)
      }
      return {
        name,
        amount: fromCents(v.cents),
        pct: catTotal > 0 ? r1((v.cents / catTotal) * 100) : 0,
        count: v.count,
        average3m,
        deltaPct,
      }
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))

  const incomeByCategory = Array.from(incMap.entries())
    .map(([name, v]) => ({
      name,
      amount: fromCents(v.cents),
      pct: income > 0 ? r1((v.cents / income) * 100) : 0,
      count: v.count,
    }))
    .sort((a, b) => b.amount - a.amount)

  const excluded: ExcludedBucket[] = Array.from(excl.entries())
    .map(([nature, v]) => ({
      nature: nature as ExcludedBucket['nature'],
      total: fromCents(v.cents),
      count: v.count,
    }))
    .sort((a, b) => b.total - a.total)

  const topExpenses = [...expenseTxs]
    .sort((a, b) => toCents(b.amount) - toCents(a.amount) || a.date.localeCompare(b.date))
    .slice(0, 10)

  const cur = monthKey(today)
  const days = month === cur ? Number(today.slice(8, 10)) : month < cur ? daysInMonth(month) : 0

  return {
    month,
    income: fromCents(income),
    expenses: fromCents(expenses),
    received: fromCents(cash.received),
    paid: fromCents(cash.paid),
    invoicePaid: fromCents(cash.invoice),
    ownIn: fromCents(cash.ownIn),
    ownOut: fromCents(cash.ownOut),
    leftover: fromCents(leftover),
    savingsRate: cash.received > 0 ? r1((leftover / cash.received) * 100) : null,
    incomeRecurring: fromCents(incomeRecurring),
    incomeExtra: fromCents(income - incomeRecurring),
    expensesFixed: fromCents(fixed),
    expensesInstallments: fromCents(installments),
    expensesVariable: fromCents(variable),
    byCategory,
    incomeByCategory,
    topExpenses,
    dailyAverage: days > 0 ? fromCents(Math.round(expenses / days)) : 0,
    transactionsCount: counted,
    excluded,
    refunds: fromCents(refunds),
    scheduled: { amount: fromCents(scheduledCents), count: scheduledCount },
  }
}

// Do mês mais antigo ao mais novo, incluindo meses zerados
export function monthHistory(txs: Transaction[], endMonth: string, months: number, cards: ReadonlySet<string> = NO_CARDS): MonthPoint[] {
  const byMonth = groupByMonth(txs)
  const outside = outsideTransferIds(txs, cards)
  const out: MonthPoint[] = []
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(endMonth, -i)
    const list = byMonth.get(m) ?? []
    const { income, expenses } = totalsOf(list)
    const cash = cashOf(list, cards, outside)
    out.push({
      month: m,
      income: fromCents(income),
      expenses: fromCents(expenses),
      received: fromCents(cash.received),
      paid: fromCents(cash.paid),
      leftover: fromCents(cash.received - cash.paid),
    })
  }
  return out
}

// Média da sobra dos últimos N meses FECHADOS com movimento (o mês corrente não entra)
export function savingsCapacity(txs: Transaction[], today: string = todayBR(), months = 3, cards: ReadonlySet<string> = NO_CARDS): number {
  const byMonth = groupByMonth(txs)
  const all = Array.from(byMonth.keys()).sort()
  if (all.length === 0 || months <= 0) return 0
  const earliest = all[0]
  const outside = outsideTransferIds(txs, cards)
  const leftovers: number[] = []
  let m = addMonths(monthKey(today), -1)
  while (m >= earliest && leftovers.length < months) {
    const list = byMonth.get(m) ?? []
    const t = totalsOf(list)
    const cash = cashOf(list, cards, outside)
    if (t.moved && (t.income > 0 || t.expenses > 0)) leftovers.push(cash.received - cash.paid)
    m = addMonths(m, -1)
  }
  if (leftovers.length === 0) return 0
  const avg = Math.round(leftovers.reduce((s, x) => s + x, 0) / leftovers.length)
  return fromCents(Math.max(0, avg))
}
