// Quanto dá para gastar hoje sem faltar para as contas até o próximo recebimento. Função pura, com os números do Plano.
import type { Account, BankItem, Transaction } from '@/types/finance'
import { accountsNow } from './bank-reads'
import { addDays, addMonths, diffDays, monthKey, todayBR } from './dates'
import { fromCents, toCents } from './money'
import { planMonth, type PlanInput, type PlanLine, type PlanMonth, type PlanSide } from './plan'

export interface Daily {
  // o que dá por dia, de hoje até a véspera do próximo recebimento
  perDay: number
  // gasto hoje, fora as contas do plano
  spent: number
  left: number
  // passou do dia
  over: number
  // por dia, a partir de amanhã, contando o que já saiu hoje. null = amanhã já é o recebimento
  tomorrow: number | null
  days: number
  next: { moment: PlanSide['moment']; payday: string }
  // recebimento que já devia ter caído e ainda não apareceu
  late: PlanSide['moment'] | null
  // a conta, em partes: conta + marcado - contas - guardar - depois + gasto de hoje = o que há para dividir
  account: number
  // pago ou recebido que só o dono disse: o saldo do banco ainda não mudou (negativo = já saiu)
  marked: number
  bills: number
  save: number
  ahead: number
  // o que saiu hoje e já está fora do saldo: volta para a conta do dia
  settled: number
  // o que há para gastar de hoje até lá
  start: number
  // falta para as contas (guardar nunca faz faltar: só leva o que há)
  short: number
  // guardado neste recebimento além do que o plano pedia, e quanto daria por dia com ele
  extra: number
  perDayWithExtra: number
}

interface DailyInput {
  accounts: Account[]
  banks: BankItem[]
  plan: PlanInput
  planOf?: (month: string) => PlanMonth
}

const MONTHS_AHEAD = 2
const c = toCents

const isCommission = (s: PlanSide) => s.moment === 'comissao'

const arrived = (s: PlanSide) => s.incomes.some((l) => l.state === 'pago')
// o banco pode mostrar com uns dias e uns centavos de diferença
const TWIN_DAYS = 7
const TWIN_CENTS = 200
// banco parado há mais que isso não segura a conta dos outros
const STALE_DAYS = 1

// O que ainda falta guardar neste mês. No começo do mês seguinte, o que entrou e saiu da caixinha depois da virada também vale.
function toSave(view: PlanMonth, o: PlanInput, month: string): number {
  const meant = new Set(o.vault?.ok)
  let saved = c(view.saved)
  if (view.month < month)
    for (const t of o.txs) if (t.nature === 'investimento' && t.status !== 'agendado' && monthKey(t.date) === month && !meant.has(t.id)) saved += t.type === 'despesa' ? c(t.amount) : -c(t.amount)
  return Math.max(0, c(view.save) - Math.max(0, saved))
}

// Marcado no Plano, anotado em Dívidas ou registrado sem dizer a conta: o saldo do banco ainda não mudou, então a
// diferença entra na conta do dia. Vale até a leitura de um outro dia, ou até o banco mostrar um lançamento igual que
// ninguém reconheceu (aí o saldo já sabe). Positivo = entrou.
function markedCents(lines: PlanLine[], txs: Transaction[], banks: ReadonlySet<string>, read: string): number {
  const byId = new Map(txs.map((t) => [t.id, t]))
  const used = new Set(lines.flatMap((l) => l.payments.map((p) => p.transaction_id)))
  const unknown = txs.filter((t) => t.account_id && banks.has(t.account_id) && (t.external_id || t.source !== 'manual') && t.status !== 'agendado' && t.nature !== 'investimento' && !used.has(t.id))
  const seen = (type: Transaction['type'], cents: number, date: string) => {
    const i = unknown.findIndex((t) => t.type === type && Math.abs(c(t.amount) - cents) <= TWIN_CENTS && Math.abs(diffDays(t.date, date)) <= TWIN_DAYS)
    if (i >= 0) unknown.splice(i, 1)
    return i >= 0
  }
  let total = 0
  for (const l of lines) {
    const income = l.item.kind === 'entrada'
    // conta dividida: no banco aparece o valor cheio
    const whole = (amount: number) => (l.item.match_amount !== null && l.expected > 0 ? Math.round((c(amount) * c(l.item.match_amount)) / c(l.expected)) : c(amount))
    const told = l.manual
      ? [{ date: l.date, amount: l.paid }]
      : l.payments.filter((p) => {
          const t = p.transaction_id ? byId.get(p.transaction_id) : null
          return !t || (t.source === 'manual' && !t.external_id && !t.account_id && !t.wallet_id)
        })
    for (const p of told) if (p.date && p.date >= read && !seen(income ? 'receita' : 'despesa', whole(p.amount), p.date)) total += income ? c(p.amount) : -c(p.amount)
  }
  return total
}

export function dailySpend(o: DailyInput): Daily | null {
  const { txs, today } = o.plan
  if (!o.plan.plan.items.some((i) => i.kind === 'entrada')) return null
  const month = monthKey(today)
  const planOf = o.planOf ?? ((m: string) => planMonth(o.plan, m))
  const views = Array.from({ length: MONTHS_AHEAD + 1 }, (_, i) => planOf(addMonths(month, i)))
  // enquanto nenhum recebimento deste mês se completou, vale também o mês passado, com o que ficou em aberto nele
  if (!views[0].sides.some((s) => s.received)) views.unshift(planOf(addMonths(month, -1)))
  const all = views.flatMap((v) => v.sides.map((side) => ({ side, old: v.month < month, save: isCommission(side) ? toSave(v, o.plan, month) : 0 })))
  const inHand = all.filter((x) => x.side.received)
  const coming = all.filter((x) => !x.side.received)
  const isIncome = (x: { side: PlanSide }) => c(x.side.income) > 0
  const nextOne = coming.find((x) => isIncome(x) && x.side.payday > today)
  if (!nextOne) return null

  const now = accountsNow(o.accounts, o.banks, txs).filter((a) => a.type === 'BANK')
  const account = now.reduce((s, a) => s + c(a.balance), 0)
  const banks = new Set(now.map((a) => a.id))
  // o banco lido há mais tempo: na dúvida, o dinheiro marcado como pago continua fora
  const reads = o.banks.filter((b) => b.read_at && now.some((a) => a.item_id === b.item_id)).map((b) => todayBR(new Date(b.read_at!))).sort()
  const read = reads.find((d) => diffDays(d, reads[reads.length - 1]) <= STALE_DAYS)
  const marked = read ? markedCents(all.flatMap((x) => [...x.side.incomes, ...x.side.bills]), txs, banks, read) : 0
  const bills = inHand.reduce((s, x) => s + c(x.side.toPay), 0)

  // Cada recebimento à frente paga as contas dele e o que manda guardar. Se um não cobre, a diferença sai de agora.
  const uncovered = (withSave: boolean) => {
    let run = 0
    let lowest = 0
    for (const x of coming) {
      const due = x.side.incomes.reduce((s, l) => s + c(l.value) - c(l.paid), 0)
      // o dia a dia até o próximo recebimento é justamente o que está sendo dividido
      const living = x.side.payday < nextOne.side.payday ? 0 : c(x.side.reserve)
      run += due - c(x.side.toPay) - living - (withSave ? x.save : 0)
      // dinheiro atrasado do mês passado não serve de folga para o que vem depois
      if (x.old) run = Math.min(0, run)
      lowest = Math.min(lowest, run)
    }
    return 0 - lowest
  }

  const known = new Set(o.accounts.map((a) => a.id))
  const planned = new Set(views.flatMap((v) => v.sides).flatMap((s) => s.bills).flatMap((l) => l.payments.map((p) => p.transaction_id)))
  let spent = 0
  // já descontado do saldo; o anotado sem conta ainda não foi
  let settled = 0
  for (const t of txs) {
    if (t.date !== today || t.status === 'agendado' || t.wallet_id || planned.has(t.id)) continue
    if (t.account_id && known.has(t.account_id) && !banks.has(t.account_id)) continue
    const cents = t.nature === 'comum' && t.type === 'despesa' ? c(t.amount) : t.nature === 'estorno' ? -c(t.amount) : 0
    spent += cents
    if (t.account_id) settled += cents
  }
  spent = Math.max(0, spent)
  settled = Math.max(0, settled)

  const days = Math.max(1, diffDays(today, nextOne.side.payday))
  // primeiro as contas; guardar leva só o que sobrar delas
  const must = uncovered(false)
  const free = account + marked - bills - must + settled
  const save = Math.min(inHand.reduce((s, x) => s + x.save, 0), Math.max(0, free))
  const ahead = must + Math.min(uncovered(true) - must, Math.max(0, free - save))
  const start = account + marked - bills - save - ahead + settled
  const perDay = Math.max(0, Math.floor(start / days))
  const after = start - spent
  const running = views.filter((v) => v.sides.some((s) => isCommission(s) && arrived(s))).pop()
  const extra = running ? Math.max(0, c(running.saved) - c(running.save)) : 0
  const late = coming.find((x) => isIncome(x) && x.side.payday <= today)
  return {
    perDay: fromCents(perDay),
    spent: fromCents(spent),
    left: fromCents(Math.max(0, perDay - spent)),
    over: fromCents(Math.max(0, spent - perDay)),
    tomorrow: days > 1 ? fromCents(Math.max(0, Math.floor(after / (days - 1)))) : null,
    days,
    next: { moment: nextOne.side.moment, payday: nextOne.side.payday },
    late: late?.side.moment ?? null,
    account: fromCents(account),
    marked: fromCents(marked),
    bills: fromCents(bills),
    save: fromCents(save),
    ahead: fromCents(ahead),
    settled: fromCents(settled),
    start: fromCents(start),
    short: fromCents(Math.max(0, -start)),
    extra: fromCents(extra),
    perDayWithExtra: fromCents(Math.max(0, Math.floor((start + extra) / days))),
  }
}

// véspera do próximo recebimento: o último dia que este dinheiro precisa cobrir
export const lastDay = (d: Daily) => addDays(d.next.payday, -1)
