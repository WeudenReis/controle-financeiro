// O Atalho do iPhone manda o valor como texto na moeda e no formato do aparelho ("R$ 45,90", "45.9", "1.234,56").
// Devolve centavos, ou null quando não há um valor legível.
export function parseAmountCents(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw !== 0 ? Math.round(Math.abs(raw) * 100) : null
  const s = String(raw ?? '').replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '')
  if (!/\d/.test(s)) return null
  // o último separador é decimal quando sobram 1 ou 2 dígitos; senão é de milhar
  const i = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  const dec = i >= 0 && s.length - i - 1 <= 2 ? s.slice(i + 1) : ''
  const int = (dec ? s.slice(0, i) : s).replace(/[.,]/g, '')
  const cents = Number(int || '0') * 100 + Number(dec.padEnd(2, '0') || '0')
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}
