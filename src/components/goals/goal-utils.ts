// Textos e contas de tela das metas. As contas de verdade vêm do domínio (goalProgress, goalsPlan).
import type { Goal } from '@/types/finance'
import type { BadgeTone } from '@/components/ui/badge'
import type { GoalProgress } from '@/lib/domain/types'
import { formatBRL } from '@/lib/domain/money'

export const SUGGESTIONS: Array<{ name: string; icon: string }> = [
  { name: 'Carro novo', icon: 'Car' },
  { name: 'Apartamento', icon: 'Buildings' },
  { name: 'Reserva de emergência', icon: 'PiggyBank' },
  { name: 'Viagem', icon: 'Airplane' },
]

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const MONTH_NAMES = MONTHS

// 'YYYY-MM' ou 'YYYY-MM-DD' -> "jul/2027"
export function monthYear(value: string): string {
  const [y, m] = value.split('-').map(Number)
  return `${MONTHS[m - 1].slice(0, 3)}/${y}`
}

// Último dia do mês, como 'YYYY-MM-DD'
export function lastDayOf(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export interface GoalState {
  label: string
  tone: BadgeTone
}

export function goalState(p: GoalProgress): GoalState | null {
  if (p.done) return { label: 'Concluída', tone: 'brand' }
  if (p.overdue) return { label: 'Prazo vencido', tone: 'out' }
  if (p.onTrack === true) return { label: 'No ritmo', tone: 'in' }
  if (p.onTrack === false) return { label: 'Fora do ritmo', tone: 'warn' }
  return null
}

// As linhas curtas de fatos da meta, só o que existe
export function goalFacts(goal: Goal, p: GoalProgress): string[] {
  const out: string[] = []
  if (!p.done) out.push(`Faltam ${formatBRL(p.remaining)}`)
  if (!p.done && goal.deadline && !p.overdue && p.requiredPerMonth !== null) {
    out.push(`Guardar ${formatBRL(p.requiredPerMonth)} por mês até ${monthYear(goal.deadline)}`)
  }
  if (!p.done && goal.deadline && p.overdue) out.push(`O prazo era ${monthYear(goal.deadline)}`)
  if (!p.done && p.projectedDate) out.push(`No seu ritmo, pronta em ${monthYear(p.projectedDate)}`)
  return out
}

export function pctText(p: GoalProgress): string {
  return `${Math.round(p.pct)}%`
}
