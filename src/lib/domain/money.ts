// Dinheiro: no banco e nas contas em centavos (inteiro); reais só na borda.

export function toCents(reais: number): number {
  return Math.round((Number(reais) || 0) * 100)
}

export function fromCents(cents: number): number {
  return Math.round(Number(cents) || 0) / 100
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// "R$ 1.234,56" (com espaço comum, sem o espaço inquebrável do Intl, para comparar em teste e tela).
// Sempre o valor de verdade: arquivos exportados, campos de edição e busca.
export function plainBRL(reais: number): string {
  return BRL.format(Number(reais) || 0).replace(/\u00a0/g, ' ')
}

// Modo discreto: no aparelho em que está ligado, as telas mostram o valor coberto.
// Só o navegador liga (lib/client/discreet); no servidor fica sempre desligado.
export const COVERED = 'R$ ••••'
let covered = false
export const isCovered = () => covered
export function setCovered(on: boolean) {
  covered = on
}

// Texto pronto que já traz o valor escrito (a Atividade vem assim do servidor)
export const coverText = (text: string) => (covered ? text.replace(/R\$\s?-?\d[\d.]*(?:,\d{1,2})?/g, COVERED) : text)

export function formatBRL(reais: number): string {
  return covered ? COVERED : plainBRL(reais)
}
