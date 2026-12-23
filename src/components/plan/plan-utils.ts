import type { PlanMoment } from '@/types/finance'
import type { PlanLine, PlanMonth } from '@/lib/domain/plan'
import { capitalize, monthName, shortDate } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'

export const MOMENT_LABEL: Record<PlanMoment, string> = { salario: '5º dia útil', comissao: 'Comissão' }

// "separado" não é "guardado": diz até quando este dinheiro tem de durar
export const SPEND_NOTE: Record<PlanMoment, string> = { salario: 'Para gastar até a comissão', comissao: 'Para gastar até o 5º dia útil' }

// Uma linha curta embaixo do nome, só quando acrescenta algo que o valor e o visto não dizem
export function lineNote(l: PlanLine, month: string): string | null {
  if (l.item.kind === 'reserva') return SPEND_NOTE[l.item.moment]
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

const commissionOf = (v: PlanMonth) => v.sides.find((s) => s.moment === 'comissao')!
const arrived = (v: PlanMonth) => commissionOf(v).incomes.some((l) => l.state === 'pago')
// ainda vem comissão neste mês (o plano tem uma, ela não foi tirada do mês e nada dela chegou)
export const waitsCommission = (v: PlanMonth) => !arrived(v) && commissionOf(v).incomes.some((l) => l.state !== 'pulado')

export type SavingState = 'nada' | 'feito' | 'parcial' | 'espera' | 'agora' | 'passou'

// Quanto guardar já é o número ao lado: aqui vai só quando, ou o que já foi
export function savingStatus(v: PlanMonth, today: string): { state: SavingState; text: string } {
  const { past } = v
  const { payday } = commissionOf(v)
  if (v.save === 0) return { state: 'nada', text: v.saved > 0 ? `Você guardou ${formatBRL(v.saved)}` : past ? 'Não sobrou para guardar' : 'Neste mês não dá para guardar' }
  if (v.saved >= v.save) return { state: 'feito', text: v.saved > v.save ? `Feito: você guardou ${formatBRL(v.saved)}` : 'Feito' }
  if (past) return { state: 'passou', text: v.saved > 0 ? `Você guardou ${formatBRL(v.saved)}` : 'Não foi guardado' }
  if (v.saved > 0) return { state: 'parcial', text: `Já foram ${formatBRL(v.saved)}, faltam ${formatBRL(v.save - v.saved)}` }
  if (waitsCommission(v)) return { state: 'espera', text: `Quando a comissão cair${payday >= today ? `, ${shortDate(payday)}` : ''}` }
  return { state: 'agora', text: arrived(v) ? 'A comissão caiu, pode guardar' : 'Depois de pagar as contas' }
}
