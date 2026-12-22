import type { PlanMoment } from '@/types/finance'
import type { PlanLine } from '@/lib/domain/plan'
import { capitalize, monthName, shortDate } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'

export const MOMENT_LABEL: Record<PlanMoment, string> = { salario: '5º dia útil', comissao: 'Comissão' }

// Uma linha curta embaixo do nome, só quando acrescenta algo que o valor e o visto não dizem
export function lineNote(l: PlanLine, month: string): string | null {
  if (l.state === 'pulado') return 'Fora deste mês'
  if (l.state === 'parcial') return `${formatBRL(l.paid)} de ${formatBRL(l.expected)}`
  if (l.state === 'pago') {
    const other = Math.abs(l.paid - l.expected) >= 1 ? `previsto ${formatBRL(l.expected)}` : null
    // a data da entrada já está no alto do cartão
    return capitalize([l.item.kind === 'conta' && l.date && shortDate(l.date), other].filter(Boolean).join(', ')) || null
  }
  if (l.item.until_month === month) return 'Última vez'
  return l.item.until_month ? `Até ${monthName(l.item.until_month)}` : null
}
