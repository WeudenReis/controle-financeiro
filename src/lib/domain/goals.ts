import type { Goal } from '@/types/finance'
import { addMonths, diffDays, monthKey, todayBR } from './dates'
import { fromCents, toCents } from './money'
import type { GoalPlanItem, GoalProgress, GoalsPlan } from './types'

export function goalProgress(goal: Goal, capacity: number, today: string = todayBR()): GoalProgress {
  const targetC = toCents(goal.target)
  const savedC = Math.max(0, goal.contributions.reduce((s, c) => s + toCents(c.amount), 0))
  const remainingC = Math.max(0, targetC - savedC)
  const done = targetC > 0 ? savedC >= targetC : true
  const pct = targetC > 0 ? Math.min(100, Math.round((savedC / targetC) * 1000) / 10) : 100
  const capC = Math.max(0, toCents(capacity))

  const overdue = !!goal.deadline && goal.deadline < today && !done
  let monthsToDeadline: number | null = null
  if (goal.deadline) {
    monthsToDeadline = Math.max(0, Math.ceil(diffDays(today, goal.deadline) / 30.4375))
  }

  let requiredPerMonth: number | null = null
  if (goal.deadline) {
    requiredPerMonth = done ? 0 : fromCents(Math.ceil(remainingC / Math.max(1, monthsToDeadline ?? 1)))
  }

  let monthsNeeded: number | null = null
  let projectedDate: string | null = null
  if (!done && capC > 0) {
    monthsNeeded = Math.max(1, Math.ceil(remainingC / capC))
    projectedDate = addMonths(monthKey(today), monthsNeeded)
  }

  let onTrack: boolean | null = null
  if (goal.deadline) {
    if (done) onTrack = true
    else if (overdue || monthsNeeded === null) onTrack = false
    else onTrack = monthsNeeded <= (monthsToDeadline ?? 0)
  }

  // aportes dos últimos 3 meses (o corrente e os 2 anteriores)
  const curMonth = monthKey(today)
  const from = addMonths(curMonth, -2)
  const recent = goal.contributions
    .filter((c) => monthKey(c.date) >= from && monthKey(c.date) <= curMonth)
    .reduce((s, c) => s + toCents(c.amount), 0)

  return {
    saved: fromCents(savedC),
    remaining: fromCents(remainingC),
    pct,
    done,
    monthsToDeadline,
    requiredPerMonth,
    projectedDate,
    onTrack,
    averageContribution: fromCents(Math.max(0, Math.round(recent / 3))),
    overdue,
  }
}

// Junta as metas ativas e diz se a sobra média dá conta do que os prazos pedem
export function goalsPlan(goals: Goal[], capacity: number, today: string = todayBR()): GoalsPlan {
  const items: GoalPlanItem[] = []
  let totalC = 0
  for (const g of goals) {
    if (g.archived_at) continue
    const p = goalProgress(g, capacity, today)
    if (p.done) continue
    items.push({ ...p, id: g.id, name: g.name })
    // meta já vencida não entra no "por mês" (não há mais meses para dividir)
    if (p.requiredPerMonth !== null && !p.overdue) totalC += toCents(p.requiredPerMonth)
  }
  const capC = Math.max(0, toCents(capacity))
  return {
    totalRequiredPerMonth: fromCents(totalC),
    capacity: fromCents(capC),
    gap: fromCents(Math.max(0, totalC - capC)),
    feasible: totalC <= capC,
    items,
  }
}
