// Quando lembrar o dono de registrar a carteira (Caju): a comissão da semana e o saldo desatualizado.
// Função pura: recebe lançamentos e carteiras, devolve o que mostrar no Início.
import type { Account, BankItem, Transaction, Wallet } from '@/types/finance'
import { accountsNow } from './bank-reads'
import { addDays, diffDays } from './dates'
import { fromCents, toCents } from './money'

export const RECENT_INCOME_DAYS = 35
export const STALE_BALANCE_DAYS = 7
export const NEW_WALLET_DAYS = 30

export interface LastIncome {
  amount: number
  category: string
  description: string
}

export interface WalletReminder {
  wallet: Wallet
  // ainda não há receita registrada na carteira nesta semana (segunda a domingo)
  commissionDue: boolean
  // o saldo não é informado há mais de 7 dias
  balanceStale: boolean
  // null = nunca entrou nada nela: falta dizer quanto recebeu no mês
  last: LastIncome | null
}

// segunda-feira da semana de `date` (YYYY-MM-DD)
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() // 0 = domingo
  return addDays(date, -((dow + 6) % 7))
}

const isCheckinIncome = (t: Transaction, w: Wallet) => t.description === `Entrada no ${w.name}`
const isCheckinSpend = (t: Transaction, w: Wallet) => t.description === `Gastos no ${w.name}`

// última entrada de verdade (a mais nova)
function lastIncomeOf(txs: Transaction[], w: Wallet): Transaction | undefined {
  return txs
    .filter((t) => t.wallet_id === w.id && t.status !== 'agendado' && t.type === 'receita' && t.nature === 'comum' && !isCheckinIncome(t, w))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))[0]
}

export interface IncomeWeek {
  // segunda e domingo
  start: string
  end: string
  // dia em que a entrada é registrada: o mesmo dia da semana da última, ou sexta; nunca no futuro
  date: string
}

const MAX_WEEKS = 8
const FRIDAY = 4

// Semanas que ainda não têm entrada registrada: desde a última, ou do começo do mês quando é a primeira vez.
export function missingIncomeWeeks(txs: Transaction[], wallet: Wallet, today: string): IncomeWeek[] {
  const last = lastIncomeOf(txs, wallet)
  const monthStart = `${today.slice(0, 7)}-01`
  const first = last ? addDays(weekStart(last.date), 7) : weekStart(monthStart)
  const offset = last ? diffDays(weekStart(last.date), last.date) : FRIDAY
  const out: IncomeWeek[] = []
  for (let start = first; start <= today; start = addDays(start, 7)) {
    let date = addDays(start, offset)
    if (date > today) date = today
    if (!last && date < monthStart) date = monthStart
    out.push({ start, end: addDays(start, 6), date })
  }
  return out.slice(-MAX_WEEKS)
}

// Como registrar a entrada: igual à última; na primeira vez, o Caju é comissão.
export function incomeTemplate(txs: Transaction[], wallet: Wallet): { description: string; category: string; amount: number | null } {
  const last = lastIncomeOf(txs, wallet)
  if (last) return { description: last.description, category: last.category, amount: last.amount }
  if (/caju/i.test(wallet.name)) return { description: `Comissão ${wallet.name}`, category: 'Comissão', amount: null }
  return { description: `Recebido em ${wallet.name}`, category: 'Renda extra', amount: null }
}

export interface CheckinPlan {
  // centavos; null = o saldo inicial não muda
  opening: number | null
  spent: number
  // tem mais do que deveria: entrou algo que não foi informado
  extra: number
}

// A conta de "entrou X e agora tem Y", em centavos. `untouched` = a carteira ainda não tem lançamento:
// o saldo com que ela nasceu é a sobra do que está sendo informado agora, e não dinheiro a mais.
export function planCheckin(o: { current: number; received: number; now: number; untouched: boolean }): CheckinPlan {
  const firstTime = o.untouched && o.received > 0
  const opening = firstTime ? Math.max(0, o.now - o.received) : null
  const expected = (opening ?? o.current) + o.received
  return { opening, spent: Math.max(0, expected - o.now), extra: Math.max(0, o.now - expected) }
}

export interface MoneyPlace {
  id: string
  label: string
  kind: 'conta' | 'guardado' | 'carteira'
  amount: number
}

// Onde está o dinheiro hoje: contas, o guardado nos bancos (caixinhas) e as carteiras. Do maior para o menor.
// Cartão de crédito não entra: é dívida, não dinheiro.
export function moneyPlaces(s: { accounts: Account[]; banks: BankItem[]; wallets: Wallet[]; transactions: Transaction[] }): { places: MoneyPlace[]; total: number } {
  const places: MoneyPlace[] = []
  const contas = accountsNow(s.accounts, s.banks, s.transactions).filter((a) => a.type === 'BANK')
  for (const a of contas) {
    const many = contas.filter((x) => x.item_id === a.item_id).length > 1
    places.push({ id: a.id, label: many ? `${a.bank_name}, ${a.name}` : a.bank_name, kind: 'conta', amount: a.balance })
  }
  for (const b of s.banks) if (b.invested !== null) places.push({ id: `guardado-${b.item_id}`, label: b.name === 'Nubank' ? 'Caixinha do Nubank' : `Guardado no ${b.name}`, kind: 'guardado', amount: b.invested })
  for (const w of s.wallets) places.push({ id: w.id, label: w.name, kind: 'carteira', amount: w.balance })
  const cheios = places.filter((p) => toCents(p.amount) !== 0).sort((a, b) => b.amount - a.amount)
  return { places: cheios, total: fromCents(cheios.reduce((sum, p) => sum + toCents(p.amount), 0)) }
}

export interface MoneySides {
  saved: { total: number; places: MoneyPlace[] }
  account: { total: number; places: MoneyPlace[] }
  wallets: MoneyPlace[]
}

// Separa o que está guardado (caixinhas) do que está na conta para usar. A carteira (Caju) fica de fora dos dois:
// é um cartão à parte, não paga conta nem fatura.
export function moneySides(places: MoneyPlace[]): MoneySides {
  const side = (kind: MoneyPlace['kind']) => {
    const mine = places.filter((p) => p.kind === kind)
    return { total: fromCents(mine.reduce((sum, p) => sum + toCents(p.amount), 0)), places: mine }
  }
  return { saved: side('guardado'), account: side('conta'), wallets: places.filter((p) => p.kind === 'carteira') }
}

// Fatura em aberto dos cartões: dinheiro que ainda vai sair
export function openInvoices(accounts: Account[]): number {
  return fromCents(accounts.filter((a) => a.type === 'CREDIT').reduce((sum, a) => sum + Math.max(0, toCents(a.balance)), 0))
}

export function walletReminders(txs: Transaction[], wallets: Wallet[], today: string): WalletReminder[] {
  const monday = weekStart(today)
  const out: WalletReminder[] = []
  for (const w of wallets) {
    const mine = txs.filter((t) => t.wallet_id === w.id && t.status !== 'agendado')
    // receita de verdade (a "Entrada no ..." que o saldo informado cria não conta como comissão)
    const lastIncome = lastIncomeOf(txs, w)
    // carteira recém-criada só com a sobra: sem dizer o que entrou, o mês fica com ganho a menos
    if (!lastIncome && mine.length === 0 && diffDays(w.created_at.slice(0, 10), today) <= NEW_WALLET_DAYS) {
      out.push({ wallet: w, commissionDue: true, balanceStale: false, last: null })
      continue
    }
    if (!lastIncome || diffDays(lastIncome.date, today) > RECENT_INCOME_DAYS) continue
    const commissionDue = lastIncome.date < monday
    const spends = mine.filter((t) => t.type === 'despesa' && isCheckinSpend(t, w)).sort((a, b) => b.date.localeCompare(a.date))
    const lastCheckin = spends[0]?.date ?? w.created_at.slice(0, 10)
    const balanceStale = diffDays(lastCheckin, today) > STALE_BALANCE_DAYS
    if (!commissionDue && !balanceStale) continue
    out.push({ wallet: w, commissionDue, balanceStale, last: { amount: lastIncome.amount, category: lastIncome.category, description: lastIncome.description } })
  }
  return out
}
