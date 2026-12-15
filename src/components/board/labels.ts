import type { CardLabel } from '@/types/finance'

// Cores do selo do cartão: sempre sólidos dos tokens, nunca cor solta
export const LABELS: Array<{ value: CardLabel; name: string; bg: string }> = [
  { value: 'verde', name: 'Verde', bg: 'bg-p-in' },
  { value: 'ambar', name: 'Âmbar', bg: 'bg-p-warn' },
  { value: 'vermelho', name: 'Vermelho', bg: 'bg-p-out' },
  { value: 'azul', name: 'Azul', bg: 'bg-p-info' },
  { value: 'cinza', name: 'Cinza', bg: 'bg-p-ink-2' },
]

export const labelOf = (v: CardLabel | null) => LABELS.find((l) => l.value === v) ?? null

// Posição fracionária entre dois vizinhos (mover não renumera ninguém)
export function between(prev: number | null, next: number | null): number {
  if (prev === null && next === null) return 1
  if (prev === null) return (next as number) - 1
  if (next === null) return prev + 1
  return (prev + next) / 2
}
