// Quando lembrar o dono de registrar a carteira (Caju): a comissão da semana e o saldo desatualizado.
// Função pura: recebe lançamentos e carteiras, devolve o que mostrar no Início.
import type { Transaction, Wallet } from '@/types/finance'
import { addDays, diffDays } from './dates'

export const RECENT_INCOME_DAYS = 35
export const STALE_BALANCE_DAYS = 7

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
  last: LastIncome
}

// segunda-feira da semana de `date` (YYYY-MM-DD)
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() // 0 = domingo
  return addDays(date, -((dow + 6) % 7))
}

const isCheckinIncome = (t: Transaction, w: Wallet) => t.description === `Entrada no ${w.name}`
const isCheckinSpend = (t: Transaction, w: Wallet) => t.description === `Gastos no ${w.name}`

export function walletReminders(txs: Transaction[], wallets: Wallet[], today: string): WalletReminder[] {
  const monday = weekStart(today)
  const out: WalletReminder[] = []
  for (const w of wallets) {
    const mine = txs.filter((t) => t.wallet_id === w.id && t.status !== 'agendado')
    // receita de verdade (a "Entrada no ..." que o saldo informado cria não conta como comissão)
    const incomes = mine.filter((t) => t.type === 'receita' && t.nature === 'comum' && !isCheckinIncome(t, w)).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
    const lastIncome = incomes[0]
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
