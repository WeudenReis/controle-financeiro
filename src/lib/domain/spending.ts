// Para onde o dinheiro vai e onde dá para cortar. Funções puras, contas em centavos, saída em reais.
import type { Transaction } from '@/types/finance'
import { addMonths, monthKey, monthLabel } from './dates'
import { isPersonTransfer, sameParty } from './merchants'
import { formatBRL, fromCents, toCents } from './money'
import { fold, normalizeDescription } from './normalize'

const counts = (t: Transaction) => t.nature === 'comum' && t.type === 'despesa' && t.status !== 'agendado'

// ───────────── Pix para pessoas ─────────────

// O que ainda não tem categoria de verdade: Pix e transferências para alguém
export const PEOPLE_CATEGORY = 'Pix e transferências'

export interface PersonFlow {
  key: string
  name: string
  sent: number
  count: number
  // o que a mesma pessoa mandou de volta no mês
  back: number
}

function personName(description: string): string {
  return description.replace(/^(?:Pix|Transferência) (?:para|de|enviad[oa]) /i, '').trim()
}

// Pix para pessoas no mês, do maior para o menor, com o que cada uma devolveu.
export function peopleFlow(txs: Transaction[], month: string): PersonFlow[] {
  const list = txs.filter((t) => monthKey(t.date) === month)
  const people: (PersonFlow & { cents: number; backCents: number })[] = []
  const find = (key: string) => people.find((p) => sameParty(p.key, key))
  for (const t of list) {
    if (!counts(t) || t.category !== PEOPLE_CATEGORY) continue
    const key = normalizeDescription(t.description, t.merchant)
    const name = personName(t.description)
    const p = find(key)
    if (p) {
      p.cents += toCents(t.amount)
      p.count++
      // fica o nome mais completo
      if (name.length > p.name.length) p.name = name
      if (key.length > p.key.length) p.key = key
    } else people.push({ key, name, sent: 0, count: 1, back: 0, cents: toCents(t.amount), backCents: 0 })
  }
  for (const t of list) {
    if (t.nature !== 'comum' || t.type !== 'receita' || t.status === 'agendado' || !isPersonTransfer(t.description)) continue
    const p = find(normalizeDescription(t.description, t.merchant))
    if (p) p.backCents += toCents(t.amount)
  }
  return people
    .map(({ cents, backCents, ...p }) => ({ ...p, sent: fromCents(cents), back: fromCents(backCents) }))
    .sort((a, b) => b.sent - a.sent || a.name.localeCompare(b.name))
}

// ───────────── Onde dá para economizar ─────────────

export type TipKind = 'juros' | 'parcelamento' | 'delivery' | 'corridas' | 'pequenos' | 'assinaturas'

export interface SavingTip {
  kind: TipKind
  title: string
  amount: number
  // uma linha curta que diz o que o número é e o que fazer
  note: string
}

const FEES = /\b(?:JUROS|MULTA|IOF|ENCARGO|TARIFA)/
const DELIVERY = /\b(?:IFOOD|99 ?FOOD|RAPPI|UBER ?EATS|MC ?DONALD|BURGER|BURGUER|BOB'?S|SUBWAY|HABIB|GIRAFFAS|ZAMP|KFC|POPEYES|DOMINO)/
const RIDES = /\b(?:UBER|99 ?(?:TECNOLOGIA|APP|POP|TAXI)|INDRIVE|CABIFY)/
const SMALL_CENTS = 2500
const MIN_TIP_CENTS = 1000

const text = (t: Transaction) => fold(`${t.description} ${t.merchant ?? ''}`)
const isFee = (t: Transaction) => t.category === 'Juros e multas' || FEES.test(text(t))
const short = (month: string) => monthLabel(month).split(' ')[0]

// Os últimos 3 meses até `month` (inclusive) que tiveram algum movimento
function windowOf(txs: Transaction[], month: string): { months: string[]; list: Transaction[] } {
  const wanted = [addMonths(month, -2), addMonths(month, -1), month]
  const list = txs.filter((t) => wanted.includes(monthKey(t.date)))
  const months = wanted.filter((m) => list.some((t) => t.status !== 'agendado' && monthKey(t.date) === m))
  return { months, list }
}

// Fatura parcelada: o banco credita o valor e cobra as parcelas. Juros = parcelas - crédito.
function invoiceInstallments(txs: Transaction[], since: string): { credit: number; total: number; n: number }[] {
  const out: { credit: number; total: number; n: number }[] = []
  for (const c of txs) {
    if (c.type !== 'receita' || !/parcelamento/i.test(c.description) || c.date < since) continue
    const parts = txs.filter(
      (p) =>
        p.type === 'despesa' &&
        p.account_id === c.account_id &&
        /parcelamento de fatura/i.test(p.description) &&
        (p.installment_total ?? 0) > 1 &&
        p.date >= c.date &&
        p.date <= addMonths(c.date.slice(0, 7), 1) + '-31',
    )
    const first = parts.find((p) => p.installment_number === 1) ?? parts[0]
    if (!first?.installment_total) continue
    out.push({ credit: toCents(c.amount), total: toCents(first.amount) * first.installment_total, n: first.installment_total })
  }
  return out
}

export function savingTips(txs: Transaction[], month: string, recurringIds: ReadonlySet<string> = new Set()): SavingTip[] {
  const { months, list } = windowOf(txs, month)
  if (months.length === 0) return []
  const spent = list.filter(counts)
  const thisMonth = spent.filter((t) => monthKey(t.date) === month)
  const sum = (l: Transaction[]) => l.reduce((s, t) => s + toCents(t.amount), 0)
  const perMonth = (cents: number) => Math.round(cents / months.length)
  const tips: (SavingTip & { rank: number })[] = []
  const window = months.length === 1 ? `Em ${short(months[0])}` : `Em ${months.length} meses`

  const fees = sum(spent.filter(isFee))
  if (fees >= MIN_TIP_CENTS / 2) tips.push({ kind: 'juros', title: 'Juros e multas', amount: fromCents(fees), note: `${window}. Some com as contas pagas em dia.`, rank: perMonth(fees) * 3 })

  for (const p of invoiceInstallments(txs, `${months[0]}-01`)) {
    const interest = p.total - p.credit
    if (interest >= MIN_TIP_CENTS / 2)
      tips.push({ kind: 'parcelamento', title: 'Fatura parcelada', amount: fromCents(interest), note: `De juros para parcelar ${formatBRL(fromCents(p.credit))} em ${p.n} vezes.`, rank: interest * 2 })
  }

  const half = (cents: number) => `Por mês. Pela metade, sobram ${formatBRL(fromCents(Math.round(cents / 2)))}.`
  const delivery = perMonth(sum(spent.filter((t) => DELIVERY.test(text(t)))))
  if (delivery >= MIN_TIP_CENTS) tips.push({ kind: 'delivery', title: 'Delivery e lanche rápido', amount: fromCents(delivery), note: half(delivery), rank: delivery })
  const rides = perMonth(sum(spent.filter((t) => RIDES.test(text(t)) && !DELIVERY.test(text(t)))))
  if (rides >= MIN_TIP_CENTS) tips.push({ kind: 'corridas', title: 'Corridas de aplicativo', amount: fromCents(rides), note: half(rides), rank: rides })

  // juros já têm a linha deles
  const small = thisMonth.filter((t) => toCents(t.amount) <= SMALL_CENTS && !recurringIds.has(t.id) && !isFee(t))
  if (small.length >= 8) {
    const total = sum(small)
    tips.push({ kind: 'pequenos', title: 'Gastos pequenos', amount: fromCents(total), note: `${small.length} de até ${formatBRL(SMALL_CENTS / 100)} em ${short(month)}.`, rank: total })
  }

  const subs = sum(thisMonth.filter((t) => t.category === 'Assinaturas'))
  if (subs >= MIN_TIP_CENTS) tips.push({ kind: 'assinaturas', title: 'Assinaturas', amount: fromCents(subs), note: `Em ${short(month)}. Cancele a que não usa.`, rank: subs / 2 })

  return tips
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 5)
    .map((t) => ({ kind: t.kind, title: t.title, amount: t.amount, note: t.note }))
}
