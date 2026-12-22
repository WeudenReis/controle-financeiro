import type { Debt } from '@/types/finance'
import { addMonths, monthKey, todayBR } from './dates'
import { fromCents, toCents } from './money'

export interface DebtProgress {
  paid: number
  remaining: number
  pct: number
  done: boolean
  // próximo pagamento, no valor combinado ou no que falta, se for menos
  next: number | null
  // mês ('YYYY-MM') do último pagamento, seguindo o combinado
  endMonth: string | null
}

export function debtProgress(debt: Debt, today: string = todayBR()): DebtProgress {
  const totalC = toCents(debt.total)
  const paidC = debt.payments.reduce((s, p) => s + toCents(p.amount), 0)
  const remainingC = Math.max(0, totalC - paidC)
  const done = remainingC === 0
  const monthlyC = debt.monthly ? toCents(debt.monthly) : 0
  const month = monthKey(today)

  let next: number | null = null
  let endMonth: string | null = null
  if (!done && monthlyC > 0) {
    next = fromCents(Math.min(monthlyC, remainingC))
    const left = Math.ceil(remainingC / monthlyC)
    // quem já pagou neste mês só volta a pagar no próximo
    const paidThisMonth = debt.payments.some((p) => monthKey(p.date) === month)
    endMonth = addMonths(month, paidThisMonth ? left : left - 1)
  }
  return {
    paid: fromCents(paidC),
    remaining: fromCents(remainingC),
    // só mostra 100% quando acabou de verdade
    pct: done ? 100 : Math.min(99, Math.round((paidC / totalC) * 1000) / 10),
    done,
    next,
    endMonth,
  }
}

export function debtsTotal(debts: Debt[]): { paid: number; remaining: number } {
  let paidC = 0
  let remainingC = 0
  for (const d of debts) {
    const p = debtProgress(d)
    paidC += toCents(p.paid)
    remainingC += toCents(p.remaining)
  }
  return { paid: fromCents(paidC), remaining: fromCents(remainingC) }
}
