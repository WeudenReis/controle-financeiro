// Avisos das contas: o que vence amanhã, o que vence hoje, o que ficou em aberto, a hora de guardar e o cofre que abriu.
// Função pura, com os mesmos números das telas.
import type { Snapshot, Transaction } from '@/types/finance'
import { addDays, monthKey } from './dates'
import { sameParty } from './merchants'
import { formatBRL, fromCents, toCents } from './money'
import { isScheduledBill } from './nature'
import { planKeys, planMonth, type PlanMonth, type PlanSide } from './plan'
import { instant, MIN } from './reminders'
import { cardIds } from './summary'
import { owedCents } from './vault'

export interface BillNotice {
  topic: 'amanha' | 'hoje' | 'aberto' | 'guardar' | 'cofre'
  title: string
  body: string
  path: string
}

type Source = Pick<Snapshot, 'transactions' | 'accounts' | 'debts' | 'plan' | 'vault'>
type Due = { name: string; cents: number }

// Dias depois do vencimento em que pergunta pelo que ficou. O banco só mostra o pagamento à noite: antes de dois dias,
// a conta paga ainda apareceria em aberto.
const ASK_AFTER = [2, 5]
const NAMES = 3

function namesOf(list: Due[]): string {
  const names = list.map((d) => d.name)
  if (names.length > NAMES) return `${names.slice(0, NAMES).join(', ')} e mais ${names.length - NAMES}`
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]
}

const totalOf = (list: Due[]) => formatBRL(fromCents(list.reduce((s, d) => s + d.cents, 0)))

const openBills = (s: PlanSide): Due[] => s.bills.map((l) => ({ name: l.item.name, cents: toCents(l.value) - toCents(l.paid) })).filter((d) => d.cents > 0)

function dueNotice(topic: 'amanha' | 'hoje', list: Due[], path: string): BillNotice {
  const day = topic === 'amanha' ? 'Amanhã' : 'Hoje'
  return list.length === 1
    ? { topic, title: `${day} vence: ${list[0].name}`, body: totalOf(list), path }
    : { topic, title: `${day}: ${list.length} contas, ${totalOf(list)}`, body: namesOf(list), path }
}

// Do cofre só é novidade o que apareceu entre a conferência anterior e esta: cada retirada avisa uma vez só.
export interface Seen {
  from: Date
  to?: Date
}

// a leitura do banco pode atrasar um dia ou dois; retirada mais velha que isso não é novidade
const VAULT_DAYS = 3

function vaultNotice({ vault, transactions }: Source, today: string, seen: Seen): BillNotice | null {
  if (!vault?.since) return null
  const from = addDays(today, -VAULT_DAYS)
  const fresh = transactions.filter((t) => {
    if (t.nature !== 'investimento' || t.type !== 'receita' || t.status === 'agendado' || t.date <= vault.since! || t.date < from || vault.ok.includes(t.id)) return false
    const at = Date.parse(t.created_at)
    return at >= seen.from.getTime() && (!seen.to || at < seen.to.getTime())
  })
  if (fresh.length === 0) return null
  const owed = owedCents(transactions, vault, today)
  return {
    topic: 'cofre',
    title: `Saíram ${formatBRL(fromCents(fresh.reduce((s, t) => s + toCents(t.amount), 0)))} do cofre`,
    body: `${owed > 0 ? `Faltam ${formatBRL(fromCents(owed))} para ele voltar ao que era. ` : ''}Era para tirar? Marque no Poupi.`,
    path: '/dashboard?cofre=1',
  }
}

export function billNotices(snap: Source, today: string, seen: Seen = { from: instant(addDays(today, -1), '00:00') }): BillNotice[] {
  const cards = cardIds(snap.accounts)
  const plans = new Map<string, PlanMonth>()
  const planOf = (month: string) => {
    if (!plans.has(month)) plans.set(month, planMonth({ plan: snap.plan, txs: snap.transactions, debts: snap.debts, cards, today, vault: snap.vault }, month))
    return plans.get(month)!
  }
  // Lançamento com data marcada que já é uma conta do plano não conta duas vezes. Sem nome no extrato, vale o valor.
  const planned = (t: Transaction) => {
    const keys = planKeys(t)
    return planOf(monthKey(t.date)).sides.some((s) => (keys.length > 0 ? s.bills.some((l) => keys.some((k) => l.item.match.some((m) => sameParty(k, m)))) : openBills(s).some((d) => d.cents === toCents(t.amount))))
  }
  const out: BillNotice[] = []

  for (const topic of ['amanha', 'hoje'] as const) {
    const day = topic === 'amanha' ? addDays(today, 1) : today
    const bills = planOf(monthKey(day)).sides.filter((s) => s.payday === day).flatMap(openBills)
    const marked = snap.transactions.filter((t) => isScheduledBill(t, cards) && t.date === day && !planned(t)).map<Due>((t) => ({ name: t.description, cents: toCents(t.amount) }))
    if (bills.length + marked.length > 0) out.push(dueNotice(topic, [...bills, ...marked], bills.length > 0 ? '/plan' : `/transactions?dia=${day}`))
  }

  const month = planOf(monthKey(today))
  const late = month.sides.filter((s) => ASK_AFTER.some((n) => addDays(s.payday, n) === today)).flatMap(openBills)
  if (late.length > 0)
    out.push({
      topic: 'aberto',
      title: late.length === 1 ? `Ainda em aberto: ${late[0].name}` : `${late.length} contas ainda em aberto`,
      body: `${late.length === 1 ? '' : `${namesOf(late)}, `}${totalOf(late)}. Já pagou? Marque no Plano.`,
      path: '/plan',
    })

  // a comissão chegou e as contas dela estão pagas: o que o Plano manda guardar já pode sair da conta
  const commission = month.sides.find((s) => s.moment === 'comissao')
  const missing = toCents(month.save) - toCents(month.saved)
  if (commission?.received && missing > 0 && openBills(commission).length === 0)
    out.push({ topic: 'guardar', title: `Guarde ${formatBRL(fromCents(missing))} na caixinha`, body: month.saved > 0 ? `Já foram ${formatBRL(month.saved)} neste mês.` : 'As contas da comissão estão pagas.', path: '/plan' })

  const vault = vaultNotice(snap, today, seen)
  if (vault) out.push(vault)
  return out
}

// ───────────── a hora do aviso ─────────────

// atrasou mais que isso (relógio parado): melhor esperar o dia seguinte do que tocar de madrugada
const TOO_LATE_MS = 6 * 60 * MIN

// o próximo horário `time` depois de `now`
export function nextCheck(time: string, today: string, now: Date): Date {
  const at = instant(today, time)
  return at > now ? at : instant(addDays(today, 1), time)
}

// "Amanhã vence" entregue depois da meia-noite já estaria errado
export const secondsLeft = (today: string, now: Date) => Math.max(60, Math.round((instant(addDays(today, 1), '00:00').getTime() - now.getTime()) / 1000))

export const tooLate = (due: Date, now: Date) => now.getTime() - due.getTime() > TOO_LATE_MS
