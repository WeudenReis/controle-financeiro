// Dinheiro: no banco e nas contas em centavos (inteiro); reais só na borda.

export function toCents(reais: number): number {
  return Math.round((Number(reais) || 0) * 100)
}

export function fromCents(cents: number): number {
  return Math.round(Number(cents) || 0) / 100
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// "R$ 1.234,56" (com espaço comum, sem o espaço inquebrável do Intl, para comparar em teste e tela)
export function formatBRL(reais: number): string {
  return BRL.format(Number(reais) || 0).replace(/ /g, ' ')
}
