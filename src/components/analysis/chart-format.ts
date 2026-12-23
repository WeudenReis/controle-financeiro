// Números abreviados do gráfico: "6,2 mil", "1,3 mi". Dinheiro por extenso fica na dica (formatBRL).
import { isCovered } from '@/lib/domain/money'

function trim(n: number): string {
  const s = n.toFixed(1).replace('.', ',')
  return s.endsWith(',0') ? s.slice(0, -2) : s
}

export function abbrevBRL(value: number): string {
  if (isCovered()) return '••'
  const n = Math.abs(Number(value) || 0)
  if (n >= 1_000_000) return `${trim(n / 1_000_000)} mi`
  if (n >= 1000) return `${trim(n / 1000)} mil`
  return String(Math.round(n))
}
