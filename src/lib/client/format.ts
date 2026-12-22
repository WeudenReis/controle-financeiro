// Formatos de data para a tela. Datas de lançamento são 'YYYY-MM-DD' (dia em Brasília); o dia é lido
// sem fuso (UTC ao meio-dia) para nunca escorregar de dia.
import { addDays, diffDays } from '@/lib/domain/dates'

function at(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}

const clean = (s: string) => s.replace(/\./g, '')

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

// "12 dez"
export function shortDate(date: string): string {
  const d = at(date)
  const mon = clean(d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }))
  return `${d.getUTCDate()} ${mon}`
}

// "12/12/2026"
export function fullDate(date: string): string {
  return at(date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
}

// "sex, 12 dez"
export function weekdayDate(date: string): string {
  const w = clean(at(date).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }))
  return `${w}, ${shortDate(date)}`
}

// "Terça, 12 de dezembro"
export function longDay(date: string): string {
  const d = at(date)
  const week = d.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' }).replace('-feira', '')
  return `${capitalize(week)}, ${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
}

// "Hoje", "Ontem", "Amanhã" ou "sex, 12 dez"
export function dayHeading(date: string, today: string): string {
  if (date === today) return 'Hoje'
  if (date === addDays(today, -1)) return 'Ontem'
  if (date === addDays(today, 1)) return 'Amanhã'
  return capitalize(weekdayDate(date))
}

// "em 3 dias", "hoje", "amanhã"
export function inDays(date: string, today: string): string {
  const n = diffDays(today, date)
  if (n <= 0) return 'hoje'
  if (n === 1) return 'amanhã'
  return `em ${n} dias`
}

// 'YYYY-MM' -> "dezembro"
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15, 12)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })
}

// 'YYYY-MM' -> "dezembro de 2026" com inicial maiúscula
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return capitalize(new Date(Date.UTC(y, m - 1, 15, 12)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many
}
