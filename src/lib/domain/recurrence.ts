// Detecção de gastos e ganhos recorrentes. Conservadora: falso positivo é pior que deixar
// passar, porque o dono tem o botão "É recorrente" (override 'sim').
import type { RecurrenceOverride, Transaction } from '@/types/finance'
import { addDays, addMonths, addMonthsToDate, dateInMonth, diffDays, monthKey, todayBR } from './dates'
import { fromCents, toCents } from './money'
import { normalizeDescription, stripNoise } from './normalize'
import type { Recurrence, RecurrenceFrequency, RecurrenceKind, UpcomingCharge } from './types'

const r1 = (n: number) => Math.round(n * 10) / 10

function median(nums: number[]): number {
  if (nums.length === 0) return 0
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function mean(nums: number[]): number {
  return nums.length ? nums.reduce((s, x) => s + x, 0) / nums.length : 0
}

// coeficiente de variação (desvio padrão / média)
function cv(nums: number[]): number {
  const m = mean(nums)
  if (nums.length < 2 || m === 0) return 0
  const variance = mean(nums.map((x) => (x - m) ** 2))
  return Math.sqrt(variance) / m
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best = ''
  let bestN = 0
  for (const [v, n] of Array.from(counts.entries())) {
    if (n > bestN) {
      best = v
      bestN = n
    }
  }
  return best
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o'])
function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((w, i) => (i > 0 && MINUSCULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}

// Valor "fixo": quase não varia, ou quase todos iguais (com um reajuste recente), ou estável agora
function isStable(amounts: number[]): boolean {
  if (cv(amounts) <= 0.05) return true
  const med = median(amounts)
  if (med > 0) {
    const near = amounts.filter((a) => Math.abs(a - med) / med <= 0.03).length
    if (near / amounts.length >= 0.7) return true
  }
  if (amounts.length >= 4 && cv(amounts.slice(-3)) <= 0.02) return true
  return false
}

const NEVER_BILL = ['Alimentação', 'Mercado']
const HABIT = ['Transporte', 'Lazer', 'Compras', 'Vestuário', 'Saúde', 'Pix e transferências', 'Serviços', 'Outros']

const CICLO: Record<RecurrenceFrequency, number> = { semanal: 7, mensal: 30, anual: 365 }

function byDateThenId(a: Transaction, b: Transaction): number {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
}

function makeLabel(txs: Transaction[], override: RecurrenceOverride | undefined, key: string): string {
  if (override?.label) return override.label
  const merchant = mostCommon(txs.map((t) => (t.merchant ?? '').trim()).filter(Boolean))
  if (merchant) return titleCase(merchant)
  // "Transferência para 99 Food": no nome do recorrente interessa quem recebe
  const desc = mostCommon(txs.map((t) => stripNoise(t.description).replace(/^(?:Pix|Transferência) (?:para|de) /, '')).filter(Boolean))
  return desc ? titleCase(desc) : titleCase(key)
}

function analyzeParcelado(
  txs: Transaction[],
  key: string,
  override: RecurrenceOverride | undefined,
  today: string,
): Recurrence {
  const sorted = [...txs].sort(byDateThenId)
  const last = sorted[sorted.length - 1]
  const number = Math.max(...sorted.map((t) => t.installment_number ?? 0))
  const total = Math.max(...sorted.map((t) => t.installment_total ?? 0))
  const remaining = Math.max(0, total - number)
  const cents = sorted.map((t) => toCents(t.amount))
  const finished = number >= total
  const status: Recurrence['status'] = finished || diffDays(last.date, today) > 45 ? 'encerrada' : 'ativa'
  const days = sorted.map((t) => Number(t.date.slice(8, 10)))
  const dom = Math.round(median(days))
  const lastMonth = monthKey(last.date)
  return {
    key,
    label: makeLabel(sorted, override, key),
    type: last.type,
    kind: 'parcelado',
    frequency: 'mensal',
    amount: last.amount,
    averageAmount: fromCents(Math.round(mean(cents))),
    monthlyAmount: last.amount,
    dayOfMonth: dom,
    occurrences: sorted.length,
    firstDate: sorted[0].date,
    lastDate: last.date,
    nextDate: status === 'ativa' && remaining > 0 ? dateInMonth(addMonths(lastMonth, 1), dom) : null,
    status,
    source: override?.decision === 'sim' ? 'confirmada' : 'detectada',
    priceChangePct: null,
    category: mostCommon(sorted.map((t) => t.category)),
    transactionIds: sorted.map((t) => t.id),
    installmentNumber: number,
    installmentTotal: total,
    remainingInstallments: remaining,
    // parcelas restantes x valor da parcela (o total da compra nem sempre vem do Open Finance)
    remainingAmount: fromCents(remaining * toCents(last.amount)),
    endMonth: addMonths(lastMonth, remaining),
  }
}

function analyzeNormal(
  txs: Transaction[],
  key: string,
  override: RecurrenceOverride | undefined,
  today: string,
): Recurrence | null {
  const sorted = [...txs].sort(byDateThenId)
  const n = sorted.length
  const confirmed = override?.decision === 'sim' || sorted.some((t) => t.is_recurring)
  const dates = sorted.map((t) => t.date)
  const cents = sorted.map((t) => toCents(t.amount))
  const months = new Set(dates.map(monthKey))
  const intervals: number[] = []
  for (let i = 1; i < n; i++) intervals.push(diffDays(dates[i - 1], dates[i]))
  const med = median(intervals)
  const ratio = n / months.size
  const spread = cv(cents)

  let frequency: RecurrenceFrequency | null = null
  // Entrada semanal (comissão) varia de valor; gasto semanal precisa ser estável para não virar hábito.
  // Com a confirmação do dono bastam 2 ocorrências, com qualquer valor.
  const weeklySpread = sorted[0].type === 'receita' ? 0.6 : 0.15
  const weekly = med >= 6 && med <= 8 && (confirmed ? n >= 2 : n >= 4 && spread <= weeklySpread)
  if (weekly) frequency = 'semanal'
  else if (months.size >= 3 && med >= 26 && med <= 35 && ratio <= 1.5 && spread <= 0.6) frequency = 'mensal'
  else if (n >= 2 && med >= 350 && med <= 380 && spread <= 0.2) frequency = 'anual'

  // Comida e mercado repetem por hábito, não por cobrança; nas outras, só o que tem valor estável é conta.
  // Com a confirmação do dono vale sempre.
  const category = mostCommon(sorted.map((t) => t.category)) ?? ''
  if (frequency && !confirmed && sorted[0].type === 'despesa' && (NEVER_BILL.includes(category) || (HABIT.includes(category) && !isStable(cents)))) return null

  if (!frequency) {
    if (!confirmed) return null
    frequency = 'mensal'
  }

  const last = sorted[n - 1]
  const stable = n < 3 || isStable(cents)
  const kind: RecurrenceKind = stable ? 'fixo' : 'variavel'
  const average = mean(cents)
  const doms = dates.map((d) => Number(d.slice(8, 10)))
  const dom = Math.round(median(doms))

  let monthly = average
  if (frequency === 'semanal') monthly = (average * 52) / 12
  else if (frequency === 'anual') monthly = average / 12
  else if (ratio > 1.5) monthly = cents.reduce((s, x) => s + x, 0) / months.size // confirmado pelo dono

  const cycleDays = CICLO[frequency]
  const status: Recurrence['status'] = diffDays(last.date, today) > cycleDays * 1.5 ? 'encerrada' : 'ativa'

  let nextDate: string | null = null
  if (status === 'ativa') {
    if (frequency === 'mensal') nextDate = dateInMonth(addMonths(monthKey(last.date), 1), dom)
    else if (frequency === 'semanal') nextDate = addDays(last.date, 7)
    else nextDate = addMonthsToDate(last.date, 12)
  }

  let priceChangePct: number | null = null
  if (kind === 'fixo' && n >= 2) {
    const prevMed = median(cents.slice(0, -1))
    if (prevMed > 0) {
      const pct = ((cents[n - 1] - prevMed) / prevMed) * 100
      if (Math.abs(pct) > 5) priceChangePct = r1(pct)
    }
  }

  return {
    key,
    label: makeLabel(sorted, override, key),
    type: last.type,
    kind,
    frequency,
    amount: last.amount,
    averageAmount: fromCents(Math.round(average)),
    monthlyAmount: fromCents(Math.round(monthly)),
    dayOfMonth: frequency === 'mensal' ? dom : null,
    occurrences: n,
    firstDate: sorted[0].date,
    lastDate: last.date,
    nextDate,
    status,
    source: confirmed ? 'confirmada' : 'detectada',
    priceChangePct,
    category: mostCommon(sorted.map((t) => t.category)),
    transactionIds: sorted.map((t) => t.id),
    installmentNumber: null,
    installmentTotal: null,
    remainingInstallments: null,
    remainingAmount: null,
    endMonth: null,
  }
}

export function detectRecurrences(
  txs: Transaction[],
  overrides: RecurrenceOverride[],
  today: string = todayBR(),
): Recurrence[] {
  const overrideByKey = new Map(overrides.map((o) => [o.key, o]))
  // Só o que aconteceu de fato e conta: natureza comum, fora os agendados
  const groups = new Map<string, { key: string; list: Transaction[] }>()
  for (const t of txs) {
    if (t.nature !== 'comum' || t.status === 'agendado') continue
    const key = normalizeDescription(t.description, t.merchant)
    const gk = `${t.type}|${key}`
    const g = groups.get(gk)
    if (g) g.list.push(t)
    else groups.set(gk, { key, list: [t] })
  }

  const out: Recurrence[] = []
  for (const { key, list } of Array.from(groups.values())) {
    const override = overrideByKey.get(key)
    if (override?.decision === 'nao') continue

    const parcelas = list.filter((t) => (t.installment_total ?? 0) > 1)
    const comuns = list.filter((t) => (t.installment_total ?? 0) <= 1)

    // Cada compra parcelada (total de parcelas diferente) é um item próprio
    const porTotal = new Map<number, Transaction[]>()
    for (const t of parcelas) {
      const k = t.installment_total ?? 0
      porTotal.set(k, [...(porTotal.get(k) ?? []), t])
    }
    for (const grupo of Array.from(porTotal.values())) out.push(analyzeParcelado(grupo, key, override, today))

    if (comuns.length > 0) {
      const rec = analyzeNormal(comuns, key, override, today)
      if (rec) out.push(rec)
    }
  }

  return out.sort(
    (a, b) =>
      (a.status === b.status ? 0 : a.status === 'ativa' ? -1 : 1) ||
      b.monthlyAmount - a.monthlyAmount ||
      a.key.localeCompare(b.key),
  )
}

// Ids dos lançamentos de recorrentes fixas ou variáveis (parcelado fica de fora)
export function recurringTransactionIds(recs: Recurrence[]): Set<string> {
  const ids = new Set<string>()
  for (const r of recs) {
    if (r.kind === 'parcelado') continue
    for (const id of r.transactionIds) ids.add(id)
  }
  return ids
}

// Próximas cobranças previstas nos próximos N dias
export function upcoming(recs: Recurrence[], today: string = todayBR(), days = 30): UpcomingCharge[] {
  const end = addDays(today, days)
  const out: UpcomingCharge[] = []
  for (const r of recs) {
    if (r.status !== 'ativa' || !r.nextDate) continue
    let date = r.nextDate
    let left = r.kind === 'parcelado' ? (r.remainingInstallments ?? 0) : Infinity
    for (let i = 0; i < 60 && date <= end && left > 0; i++) {
      if (date >= today) out.push({ key: r.key, label: r.label, date, amount: r.amount, type: r.type })
      left--
      if (r.frequency === 'semanal') date = addDays(date, 7)
      else if (r.frequency === 'anual') date = addMonthsToDate(date, 12)
      else date = dateInMonth(addMonths(monthKey(date), 1), r.dayOfMonth ?? Number(date.slice(8, 10)))
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label))
}
