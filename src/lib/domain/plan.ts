// Plano do mês: casa os lançamentos do extrato com as contas planejadas e calcula o que sobra em cada
// recebimento. Função pura: recebe o plano e os lançamentos, devolve o que mostrar.
import type { Debt, Plan, PlanItem, PlanMark, PlanMoment, Transaction, Vault } from '@/types/finance'
import { addDays, addMonths, dateInMonth, daysInMonth, diffDays, monthKey } from './dates'
import { sameParty } from './merchants'
import { fromCents, toCents } from './money'
import { normalizeDescription } from './normalize'
import { outsideTransferIds } from './own-transfers'
import { owedCents } from './vault'

export const MOMENTS: PlanMoment[] = ['salario', 'comissao']
export const COMMISSION_DAY = 20

export interface PlanInput {
  plan: Plan
  txs: Transaction[]
  debts: Debt[]
  cards: ReadonlySet<string>
  today: string
  vault?: Vault
}

export interface PlanPayment {
  id: string
  // null = anotado na dívida, ainda sem o lançamento do banco
  transaction_id: string | null
  label: string
  date: string
  amount: number
}

export type PlanState = 'pago' | 'parcial' | 'falta' | 'pulado'

export interface PlanLine {
  item: PlanItem
  state: PlanState
  expected: number
  // o que já saiu (ou entrou)
  paid: number
  // o que pesa na conta do mês: o real quando pago, o previsto quando falta
  value: number
  payments: PlanPayment[]
  // dia em que completou; null = ainda não ou marcado sem data
  date: string | null
  // marcado pelo dono, sem lançamento do banco
  manual: boolean
  mark: PlanMark | null
}

export interface PlanSide {
  moment: PlanMoment
  payday: string
  incomes: PlanLine[]
  bills: PlanLine[]
  reserves: PlanLine[]
  income: number
  // o dinheiro deste recebimento já chegou
  received: boolean
  paid: number
  toPay: number
  reserve: number
  left: number
}

export interface PlanMonth {
  month: string
  // mês que já acabou: o que vale é o que aconteceu, não o que falta fazer
  past: boolean
  sides: PlanSide[]
  toPay: number
  billsCount: number
  billsPaid: number
  left: number
  // quanto guardar depois da comissão
  save: number
  // a parte de `save` que devolve o que saiu do cofre
  owed: number
  // quanto já foi guardado desde a comissão
  saved: number
}

// ───────────── datas ─────────────

const HOLIDAYS = new Set(['01-01', '05-01', '09-07', '11-02'])

// 5º dia útil (sábado conta, como manda a CLT); quando cai no sábado, o banco paga na sexta.
export function fifthBusinessDay(month: string): string {
  let count = 0
  let previous = ''
  for (let day = 1; day <= 15; day++) {
    const date = dateInMonth(month, day)
    const [y, m, d] = date.split('-').map(Number)
    const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
    if (dow === 0 || HOLIDAYS.has(date.slice(5))) continue
    count++
    if (count === 5) return dow === 6 && previous ? previous : date
    previous = date
  }
  return previous
}

export function paydayOf(month: string, moment: PlanMoment): string {
  return moment === 'salario' ? fifthBusinessDay(month) : dateInMonth(month, COMMISSION_DAY)
}

// ───────────── quanto é a conta neste mês ─────────────

export const runsIn = (i: PlanItem, month: string) => i.from_month <= month && (!i.until_month || i.until_month >= month)
const markOf = (plan: Plan, id: string, month: string) => plan.marks.find((m) => m.item_id === id && m.month === month)
// mês do plano que o pagamento da dívida quitou
export const paymentMonth = (p: { date: string; month?: string | null }) => p.month ?? monthKey(p.date)
const amounts = (items: PlanItem[]) => items.reduce((s, i) => s + toCents(i.amount), 0)

// Conta ligada a uma dívida termina sozinha: no último mês é só o que falta, depois disso some.
// Para os meses à frente, desconta antes o que ainda vai sair até lá.
function debtShares(o: PlanInput, month: string): Map<string, number> {
  const shares = new Map<string, number>()
  for (const debt of o.debts) {
    const items = o.plan.items.filter((i) => i.debt_id === debt.id)
    if (items.length === 0) continue
    const paidIn = (test: (m: string) => boolean) => debt.payments.reduce((s, p) => (test(paymentMonth(p)) ? s + toCents(p.amount) : s), 0)
    const planned = (m: string) => items.filter((i) => runsIn(i, m) && markOf(o.plan, i.id, m)?.state !== 'pulado')
    let left = toCents(debt.total) - paidIn((m) => m < month)
    for (let m = monthKey(o.today); m < month; m = addMonths(m, 1)) {
      const all = planned(m)
      const open = all.filter((i) => markOf(o.plan, i.id, m)?.state !== 'pago')
      left -= Math.max(0, Math.min(amounts(open), amounts(all) - paidIn((x) => x === m)))
    }
    const going = new Set(planned(month))
    for (const i of items) {
      const share = Math.max(0, Math.min(toCents(i.amount), left))
      shares.set(i.id, share)
      if (going.has(i)) left -= share
    }
  }
  return shares
}

// ───────────── reconhecer pagamentos ─────────────

const ANONYMOUS = /^(?:PIX|TRANSFERENCIA) (?:ENVIAD|RECEBID)[AO]$|^SEM DESCRICAO$/

// Nomes que o lançamento pode ter no plano. Vazio = o banco não disse quem é.
export function planKeys(t: Pick<Transaction, 'description' | 'merchant'>): string[] {
  const keys = [normalizeDescription(t.description), normalizeDescription(t.description, t.merchant)]
  return Array.from(new Set(keys)).filter((k) => !ANONYMOUS.test(k))
}

interface Slot {
  item: PlanItem
  // valor procurado no extrato
  target: number
  expected: number
  got: Array<{ tx: Transaction; cents: number }>
  closed: boolean
}

interface Candidate {
  tx: Transaction
  cents: number
  keys: string[]
  // transferência com o nome do dono: só vale com o valor certo
  strict: boolean
}

const near = (target: number) => Math.max(500, Math.round(target * 0.05))
const TIGHT = 200
const CARRY_DAYS = 3
// anotado na mão e visto no extrato: o mesmo pagamento, ainda que com dias ou centavos de diferença
const TWIN_DAYS = 7
const samePayment = (a: { cents: number; date: string }, b: { cents: number; date: string }) => Math.abs(a.cents - b.cents) <= TIGHT && Math.abs(diffDays(a.date, b.date)) <= TWIN_DAYS
const sum = (list: Array<{ cents: number }>) => list.reduce((s, x) => s + x.cents, 0)
const momentOf = (date: string): PlanMoment => (Number(date.slice(8, 10)) <= 10 ? 'salario' : 'comissao')

const isDone = (s: Slot) => s.closed || (s.item.varies || s.item.kind === 'entrada' ? s.got.length > 0 : s.got.length > 0 && sum(s.got) >= s.target - near(s.target))

function candidate(t: Transaction, cards: ReadonlySet<string>, outside: Set<string>): Candidate | null {
  if (t.status === 'agendado') return null
  const onCard = Boolean(t.account_id && cards.has(t.account_id))
  const ok =
    t.nature === 'comum' ||
    (t.type === 'despesa' && ((t.nature === 'fatura' && !onCard) || (t.nature === 'transferencia' && outside.has(t.id))))
  if (!ok) return null
  return { tx: t, cents: toCents(t.amount), keys: planKeys(t), strict: t.nature === 'transferencia' }
}

// O lançamento pode ser desta conta? Sem nome no extrato, só pelo valor (ver `tolerance`).
function fits(c: Candidate, s: Slot): boolean {
  if ((c.tx.type === 'receita') !== (s.item.kind === 'entrada')) return false
  if (c.keys.length === 0) return s.item.kind === 'conta'
  return c.keys.some((k) => s.item.match.some((m) => sameParty(k, m)))
}

// Quanto o valor pode fugir do previsto e ainda ser a mesma conta, com um pagamento só.
// Sem nome, exige os centavos iguais; valor redondo (R$ 50,00) pode ser qualquer coisa e fica para o dono.
function tolerance(c: Candidate, s: Slot): number {
  if (c.keys.length === 0) return s.target % 1000 === 0 ? -1 : 0
  return c.strict ? TIGHT : near(s.target)
}

// Combinação de 2 ou mais contas que soma o valor pago ("mandei tudo num Pix só")
function subset(slots: Slot[], cents: number): Slot[] | null {
  const n = Math.min(slots.length, 8)
  let best: Slot[] | null = null
  let bestDiff = TIGHT + 1
  for (let mask = 1; mask < 1 << n; mask++) {
    const pick = slots.filter((_, i) => mask & (1 << i))
    if (pick.length < 2) continue
    const diff = Math.abs(pick.reduce((s, x) => s + x.target, 0) - cents)
    if (diff < bestDiff) {
      best = pick
      bestDiff = diff
    }
  }
  return best
}

function matchMonth(o: PlanInput, month: string, carry: boolean): { slots: Slot[]; free: Candidate[] } {
  const slots: Slot[] = []
  const shares = debtShares(o, month)
  for (const item of o.plan.items) {
    if (item.kind === 'reserva' || !runsIn(item, month)) continue
    const expected = shares.get(item.id) ?? toCents(item.amount)
    if (expected === 0) continue
    const mark = markOf(o.plan, item.id, month)
    // o que o dono disse que pagou vale mais que o previsto na hora de procurar
    const said = mark?.state === 'pago' && mark.amount ? toCents(mark.amount) : expected
    slots.push({ item, expected, target: item.match_amount !== null ? toCents(item.match_amount) : said, got: [], closed: mark?.state === 'pulado' })
  }

  const links = new Map(o.plan.links.map((l) => [l.transaction_id, l]))
  const outside = outsideTransferIds(o.txs, o.cards)
  const pool: Candidate[] = []
  const inMonth = o.txs.filter((t) => monthKey(t.date) === month).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  // o que o dono escolheu vale mais que qualquer regra (pode ser um lançamento de outro mês)
  for (const t of o.txs) {
    const l = links.get(t.id)
    if (!l?.item_id || (l.month ?? monthKey(t.date)) !== month) continue
    slots.find((s) => s.item.id === l.item_id)?.got.push({ tx: t, cents: toCents(t.amount) })
  }
  for (const t of inMonth) {
    if (links.has(t.id)) continue
    const c = candidate(t, o.cards, outside)
    if (c) pool.push(c)
  }

  const free = new Set(pool)
  const give = (c: Candidate, s: Slot, cents = c.cents) => {
    s.got.push({ tx: c.tx, cents })
    free.delete(c)
  }

  // Conta paga nos últimos dias do mês anterior, quando a de lá já estava paga (e já existia no plano)
  const late = new Set<Candidate>()
  if (carry) {
    const start = addDays(`${month}-01`, -CARRY_DAYS)
    for (const c of matchMonth(o, addMonths(month, -1), false).free) if (c.tx.date >= start && !c.strict) late.add(c)
  }

  // 1. valor certo (ou quase) para quem recebe
  const pairs: Array<{ c: Candidate; s: Slot; diff: number; off: number }> = []
  for (const c of [...pool, ...Array.from(late)]) {
    for (const s of slots) {
      if (s.got.length > 0 || isDone(s) || !fits(c, s)) continue
      if (late.has(c) && s.item.from_month >= month) continue
      const diff = Math.abs(c.cents - s.target)
      if (diff > (late.has(c) ? Math.min(TIGHT, tolerance(c, s)) : tolerance(c, s))) continue
      pairs.push({ c, s, diff, off: momentOf(c.tx.date) === s.item.moment ? 0 : 1 })
    }
  }
  pairs.sort((a, b) => a.diff - b.diff || a.off - b.off || a.c.tx.date.localeCompare(b.c.tx.date))
  for (const { c, s } of pairs) {
    if (s.got.length > 0 || !(free.has(c) || late.has(c))) continue
    give(c, s)
    late.delete(c)
  }

  const named = () => Array.from(free).filter((c) => c.keys.length > 0 && !c.strict)
  const open = (c: Candidate) => slots.filter((s) => !isDone(s) && fits(c, s))
  const shared = (s: Slot) => slots.some((x) => x !== s && x.item.kind === s.item.kind && x.item.match.some((k) => s.item.match.some((m) => sameParty(k, m))))

  // 2. valor que muda todo mês e entradas: vale o primeiro, com o que mais saiu no mesmo dia
  for (const s of slots) {
    if (s.closed || s.got.length > 0 || !(s.item.varies || s.item.kind === 'entrada')) continue
    const min = s.target * (s.item.kind === 'entrada' ? 0.5 : 0.2)
    const his = named().filter((c) => fits(c, s))
    const days = Array.from(new Set(his.map((c) => c.tx.date))).sort()
    const day = days.find((d) => sum(his.filter((c) => c.tx.date === d)) >= min)
    for (const c of his) if (c.tx.date === day) give(c, s)
  }

  // 3. um Pix só para várias contas da mesma pessoa
  for (const c of named()) {
    const pick = subset(open(c).filter((s) => s.got.length === 0), c.cents)
    if (!pick) continue
    let rest = c.cents
    pick.forEach((s, i) => {
      const part = i === pick.length - 1 ? rest : s.target
      rest -= part
      give(c, s, part)
    })
  }

  // 4. pago em pedaços, ou com valor diferente do previsto. Pix pequeno para a mesma pessoa não conta.
  for (const c of named()) {
    const options = open(c).filter((s) => c.cents >= s.target * (shared(s) ? 0.5 : 0.2) || s.got.some((g) => g.tx.date === c.tx.date))
    if (options.length === 0) continue
    const missing = (s: Slot) => Math.abs(s.target - sum(s.got) - c.cents)
    const moment = momentOf(c.tx.date)
    options.sort((a, b) => Number(a.item.moment !== moment) - Number(b.item.moment !== moment) || missing(a) - missing(b))
    give(c, options[0])
  }

  // 5. o restinho do mesmo dia (paguei R$ 290 e depois R$ 10)
  for (const c of named()) {
    const s = slots.find((x) => !x.closed && x.item.kind === 'conta' && x.got.some((g) => g.tx.date === c.tx.date) && fits(c, x) && !shared(x) && sum(x.got) + c.cents <= x.target + TIGHT)
    if (s) give(c, s)
  }

  return { slots, free: Array.from(free) }
}

// ───────────── pagamento de dívida: o anotado na mão e o do extrato ─────────────

export interface Paid {
  id: string
  cents: number
  date: string
}

// O mesmo dinheiro pode estar anotado na mão e aparecer no extrato. Primeiro casa um a um o que bate. O resto só
// se soma quando cabe no previsto do mês; se passa, são dois jeitos de contar o mesmo pagamento e vale o maior.
// `bank` e `hand` = quanto de cada um conta.
export function mergePaid(expected: number, seen: Paid[], noted: Paid[]): { twins: Map<string, string>; bank: Map<string, number>; hand: Map<string, number> } {
  const twins = new Map<string, string>()
  const bank = seen.slice()
  const hand: Paid[] = []
  let open = expected
  for (const n of noted) {
    const i = bank.findIndex((x) => samePayment(x, n))
    if (i < 0) {
      hand.push(n)
      continue
    }
    twins.set(n.id, bank[i].id)
    open -= bank[i].cents
    bank.splice(i, 1)
  }
  const share = (list: Paid[], total: number) => {
    let left = total
    return new Map(
      list.map((x) => {
        const cents = Math.min(x.cents, left)
        left -= cents
        return [x.id, cents]
      }),
    )
  }
  const [b, h] = [sum(bank), sum(hand)]
  const both = b + h <= open + near(expected)
  return { twins, bank: share(bank, both ? b : Math.max(0, b - h)), hand: share(hand, both ? h : Math.max(0, h - b)) }
}

// conta dividida: o banco mostra o valor cheio, aqui conta só a minha parte
const mine = (s: Slot, cents: number) => (s.item.match_amount !== null ? Math.round((cents * s.expected) / s.target) : cents)

// O que foi anotado nas dívidas e o banco ainda não trouxe, cada pagamento em uma conta só
function annotated(o: PlanInput, slots: Slot[], month: string): Map<Slot, Paid[]> {
  const out = new Map<Slot, Paid[]>()
  const refused = new Set(o.plan.links.filter((l) => !l.item_id).map((l) => l.transaction_id))
  for (const debt of o.debts) {
    const own = slots.filter((s) => s.item.debt_id === debt.id && !s.closed)
    if (own.length === 0) continue
    // os que o próprio plano criou são o extrato de novo: ficam de fora
    const byHand = debt.payments.filter((p) => !p.auto)
    const got = own.flatMap((s) => s.got.map((g) => ({ id: g.tx.id, cents: mine(s, g.cents), date: g.tx.date })))
    const tied = new Set(byHand.map((p) => p.transaction_id).filter((id) => got.some((g) => g.id === id)))
    const expected = own.reduce((x, s) => x + s.expected, 0) - sum(got.filter((g) => tied.has(g.id)))
    const noted = byHand
      .filter((p) => paymentMonth(p) === month && !(p.transaction_id && (tied.has(p.transaction_id) || refused.has(p.transaction_id))))
      .map((p) => ({ id: p.id, cents: toCents(p.amount), date: p.date }))
    const { hand } = mergePaid(expected, got.filter((g) => !tied.has(g.id)), noted)
    const total = (s: Slot) => s.got.reduce((x, g) => x + mine(s, g.cents), 0) + sum(out.get(s) ?? [])
    for (const n of noted) {
      const cents = hand.get(n.id)
      if (!cents) continue
      const missing = own.filter((s) => total(s) < s.expected - near(s.expected))
      const slot = missing.find((s) => s.item.moment === momentOf(n.date)) ?? missing[0] ?? own[0]
      out.set(slot, [...(out.get(slot) ?? []), { ...n, cents }])
    }
  }
  return out
}

// ───────────── o mês pronto para a tela ─────────────

function toLine(s: Slot, o: PlanInput, month: string, notes: Paid[]): PlanLine {
  const { item } = s
  const mark = markOf(o.plan, item.id, month) ?? null
  const payments: Array<PlanPayment & { cents: number }> = s.got.map(({ tx, cents }) => ({
    id: tx.id,
    transaction_id: tx.id,
    label: tx.description,
    date: tx.date,
    cents: mine(s, cents),
    amount: 0,
  }))

  const written = notes.length > 0 ? o.debts.flatMap((d) => d.payments) : []
  for (const n of notes) payments.push({ id: n.id, transaction_id: null, label: written.find((p) => p.id === n.id)?.note || 'Anotado em Dívidas', date: n.date, cents: n.cents, amount: 0 })
  payments.sort((a, b) => a.date.localeCompare(b.date))
  for (const p of payments) p.amount = fromCents(p.cents)

  const skipped = mark?.state === 'pulado'
  const marked = mark?.state === 'pago'
  const manual = marked && payments.length === 0
  const paidC = skipped ? 0 : manual ? (mark.amount !== null ? toCents(mark.amount) : s.expected) : sum(payments)
  const enough = item.varies || item.kind === 'entrada' || month < monthKey(o.today) ? payments.length > 0 : paidC > 0 && paidC >= s.expected - near(s.expected)
  const state: PlanState = skipped ? 'pulado' : marked || enough ? 'pago' : payments.length > 0 ? 'parcial' : 'falta'
  const valueC = state === 'pulado' ? 0 : state === 'pago' ? paidC : Math.max(s.expected, paidC)
  return {
    item,
    state,
    expected: fromCents(s.expected),
    paid: fromCents(paidC),
    value: fromCents(valueC),
    payments: payments.map(({ cents: _, ...p }) => p),
    date: state !== 'pago' ? null : (payments[payments.length - 1]?.date ?? mark?.date ?? null),
    manual,
    mark,
  }
}

// Guardar 80% do que sobra no mês, em múltiplos de R$ 50: o resto fica de folga na conta.
export function suggestSaving(left: number): number {
  return Math.max(0, Math.floor((toCents(left) * 0.8) / 5000) * 50)
}

export function planMonth(o: PlanInput, month: string): PlanMonth {
  const { slots } = matchMonth(o, month, true)
  const notes = annotated(o, slots, month)
  const lines = slots.map((s) => toLine(s, o, month, notes.get(s) ?? []))
  const bySize = (a: PlanLine, b: PlanLine) => b.item.amount - a.item.amount || a.item.name.localeCompare(b.item.name)
  const total = (list: PlanLine[], f: (l: PlanLine) => number) => list.reduce((s, l) => s + toCents(f(l)), 0)

  const sides = MOMENTS.map<PlanSide>((moment) => {
    const of = (kind: PlanItem['kind']) => lines.filter((l) => l.item.moment === moment && l.item.kind === kind).sort(bySize)
    const incomes = of('entrada')
    const bills = of('conta')
    const reserves = o.plan.items
      .filter((i) => i.kind === 'reserva' && i.moment === moment && runsIn(i, month))
      .map<PlanLine>((item) => ({ item, state: 'falta', expected: item.amount, paid: 0, value: item.amount, payments: [], date: null, manual: false, mark: null }))
      .sort(bySize)
    const income = total(incomes, (l) => l.value)
    const reserve = total(reserves, (l) => l.value)
    const paid = total(bills, (l) => l.paid)
    const toPay = total(bills, (l) => l.value - l.paid)
    const active = incomes.filter((l) => l.state !== 'pulado')
    return {
      moment,
      payday: paydayOf(month, moment),
      incomes,
      bills,
      reserves,
      income: fromCents(income),
      received: active.length > 0 && active.every((l) => l.state === 'pago'),
      paid: fromCents(paid),
      toPay: fromCents(toPay),
      reserve: fromCents(reserve),
      left: fromCents(income - paid - toPay - reserve),
    }
  })

  const bills = sides.flatMap((s) => s.bills).filter((l) => l.state !== 'pulado')
  const left = fromCents(sides.reduce((s, x) => s + toCents(x.left), 0))
  // Conta o que foi guardado desde que a comissão começou a chegar. Mês sem comissão: desde o salário.
  const from = sides.find((s) => s.moment === 'comissao' && s.incomes.some((l) => l.state !== 'pulado')) ?? sides[0]
  // marcada na mão, a data é a do toque e não a de quando chegou: vale a parte do mês inteira
  const since = from.incomes
    .map((l) => (l.state !== 'pago' ? null : l.manual ? `${month}-${from.moment === 'comissao' ? '11' : '01'}` : l.date))
    .filter((d): d is string => d !== null)
    .sort()[0] as string | undefined
  const end = `${month}-${daysInMonth(month)}`
  const meant = new Set(o.vault?.ok)
  let savedC = 0
  if (since) {
    for (const t of o.txs) {
      if (t.nature !== 'investimento' || t.status === 'agendado' || t.date < since || t.date > end || meant.has(t.id)) continue
      savedC += t.type === 'despesa' ? toCents(t.amount) : -toCents(t.amount)
    }
  }
  // O que saiu do cofre volta na comissão, sem passar do que sobra. Tirado depois dela, aumenta o que falta guardar.
  const base = toCents(suggestSaving(left))
  const closed = o.vault?.since && month <= monthKey(o.today) ? o.vault : null
  const hole = closed ? owedCents(o.txs, closed, since ? addDays(since, -1) : end < o.today ? end : o.today) + Math.max(0, -savedC) : 0
  const save = Math.min(base + hole, Math.max(base, toCents(left)))
  return {
    month,
    past: month < monthKey(o.today),
    sides,
    toPay: fromCents(sides.reduce((s, x) => s + toCents(x.toPay), 0)),
    billsCount: bills.length,
    billsPaid: bills.filter((l) => l.state === 'pago').length,
    left,
    save: fromCents(save),
    owed: fromCents(save - base),
    saved: fromCents(Math.max(0, savedC)),
  }
}

// O plano tem uma conta para pagar a fatura? (o nome de quem já recebeu a fatura está em alguma conta deste mês)
export function invoiceInPlan(o: PlanInput, month: string): boolean {
  const paid = o.txs.filter((t) => t.nature === 'fatura' && t.type === 'despesa' && !(t.account_id && o.cards.has(t.account_id)))
  const ids = new Set(paid.map((t) => t.id))
  const keys = Array.from(new Set(paid.flatMap(planKeys)))
  const linked = new Set(o.plan.links.filter((l) => l.item_id && ids.has(l.transaction_id)).map((l) => l.item_id))
  return o.plan.items.some((i) => i.kind === 'conta' && runsIn(i, month) && (linked.has(i.id) || i.match.some((m) => keys.some((k) => sameParty(k, m)))))
}

// Lançamentos do mês (e do fim do anterior) que ainda não são de nenhuma conta, do valor mais perto para o mais longe
export function planCandidates(o: PlanInput, view: PlanMonth, line: PlanLine): Transaction[] {
  const used = new Set(view.sides.flatMap((s) => [...s.incomes, ...s.bills]).flatMap((l) => l.payments.map((p) => p.transaction_id)))
  const start = addDays(`${view.month}-01`, -7)
  const end = addDays(`${view.month}-${daysInMonth(view.month)}`, 7)
  const target = toCents(line.item.match_amount ?? line.expected)
  const type = line.item.kind === 'entrada' ? 'receita' : 'despesa'
  return o.txs
    .filter((t) => t.type === type && t.status !== 'agendado' && t.nature !== 'investimento' && t.date >= start && t.date <= end && !used.has(t.id))
    .sort((a, b) => Math.abs(toCents(a.amount) - target) - Math.abs(toCents(b.amount) - target) || b.date.localeCompare(a.date))
}

// ───────────── para onde vai o que sobra ─────────────

// A caixinha é uma vez por mês, na comissão: o que sobra do 5º dia útil espera na conta até lá, e o que falta
// nele sai dela. Por isso o destino é um só para o mês.
export interface PlanFate {
  // o que passa do 5º dia útil para a comissão; negativo = ela cobre o que faltou
  carry: number
  // fica na conta depois de guardar; negativo = falta no mês
  stay: number
  // o que a caixinha leva (em mês que passou, o que levou), sem passar do que sobra
  box: number
}

export function planFate(view: PlanMonth): PlanFate {
  const left = toCents(view.left)
  const box = Math.min(Math.max(view.past ? 0 : toCents(view.save), toCents(view.saved)), Math.max(0, left))
  return { carry: view.sides[0].left, stay: fromCents(left - box), box: fromCents(box) }
}

// ───────────── a barra do recebimento, em blocos ─────────────

export type BlockTone = 'paid' | 'open' | 'reserve' | 'save' | 'left'

export interface PlanBlock {
  key: string
  cents: number
  tone: BlockTone
}

// O dinheiro do recebimento repartido: um bloco por conta, do tamanho do valor.
// `limit` = onde o dinheiro acaba (0 a 1), quando as contas passam do que entra.
export function planBlocks(side: PlanSide, view: PlanMonth): { blocks: PlanBlock[]; limit: number | null } {
  const blocks: PlanBlock[] = []
  const last = side.moment === 'comissao'
  const fate = planFate(view)
  const carry = last ? toCents(fate.carry) : 0
  if (carry < 0) blocks.push({ key: 'antes', cents: -carry, tone: view.sides[0].toPay > 0 ? 'open' : 'paid' })
  for (const l of side.bills) {
    const paid = toCents(l.paid)
    if (paid > 0) blocks.push({ key: `${l.item.id}-p`, cents: paid, tone: 'paid' })
    if (toCents(l.value) > paid) blocks.push({ key: l.item.id, cents: toCents(l.value) - paid, tone: 'open' })
  }
  for (const l of side.reserves) blocks.push({ key: l.item.id, cents: toCents(l.value), tone: 'reserve' })
  const out = blocks.reduce((s, b) => s + b.cents, 0)
  const have = toCents(side.income) + Math.max(0, carry)
  const box = last ? toCents(fate.box) : 0
  if (box > 0) blocks.push({ key: 'caixinha', cents: box, tone: 'save' })
  if (have - out - box > 0) blocks.push({ key: 'sobra', cents: have - out - box, tone: 'left' })
  return { blocks, limit: have < out && out > 0 ? have / out : null }
}
