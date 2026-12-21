// Lista de notas agrupada por data, como quem procura: fixadas, hoje, ontem, a semana, o mês, os meses do ano.
import type { NoteSummary } from '@/types/finance'
import { diffDays, isoToBRDate } from './dates'

export interface NoteGroup {
  label: string
  notes: NoteSummary[]
}

function labelOf(day: string, today: string): string {
  const n = diffDays(day, today)
  if (n <= 0) return 'Hoje'
  if (n === 1) return 'Ontem'
  if (n <= 7) return '7 dias anteriores'
  if (n <= 30) return '30 dias anteriores'
  const [y, m] = day.split('-').map(Number)
  if (y !== Number(today.slice(0, 4))) return String(y)
  const month = new Date(Date.UTC(y, m - 1, 15, 12)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })
  return month[0].toUpperCase() + month.slice(1)
}

// Recebe na ordem da tela (fixadas primeiro, depois da mais nova para a mais velha).
export function groupNotes(notes: NoteSummary[], today: string): NoteGroup[] {
  const out: NoteGroup[] = []
  for (const n of notes) {
    const label = n.pinned && !n.deleted_at ? 'Fixadas' : labelOf(isoToBRDate(n.edited_at), today)
    const last = out[out.length - 1]
    if (last?.label === label) last.notes.push(n)
    else out.push({ label, notes: [n] })
  }
  return out
}
