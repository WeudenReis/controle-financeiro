// Dados INVENTADOS para teste (nunca reais). Gerador determinístico de 7 meses
// (2026-06 a 2026-12, hoje = 2026-12-15) com os casos que as análises precisam acertar.
import type { Transaction } from '@/types/finance'
import { classifyNature } from './nature'
import { toCents, fromCents } from './money'
import { dateInMonth } from './dates'

export const FIXTURE_TODAY = '2026-12-15'
export const FIXTURE_MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']

let seq = 0

export function makeTx(p: Partial<Transaction> & Pick<Transaction, 'description' | 'amount' | 'type' | 'date'>): Transaction {
  seq++
  return {
    id: p.id ?? `tx-${String(seq).padStart(4, '0')}`,
    category: 'Outros',
    status: 'pago',
    nature: 'comum',
    source: 'pluggy',
    notes: null,
    merchant: null,
    account_id: 'acc-bank',
    wallet_id: null,
    external_id: `ext-${seq}`,
    installment_number: null,
    installment_total: null,
    category_locked: false,
    nature_locked: false,
    is_recurring: false,
    created_at: '2026-12-15T12:00:00.000Z',
    updated_at: '2026-12-15T12:00:00.000Z',
    ...p,
  }
}

// gerador pseudoaleatório com semente (mulberry32)
function rng(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface FixtureOptions {
  // true = há conta de cartão conectada (compras do cartão entram; fatura não conta como gasto)
  hasCreditAccount?: boolean
}

export function buildFixture(opts: FixtureOptions = {}): Transaction[] {
  const hasCredit = opts.hasCreditAccount ?? true
  const rand = rng(42)
  const txs: Transaction[] = []
  const today = FIXTURE_TODAY

  const add = (
    p: Partial<Transaction> & Pick<Transaction, 'description' | 'amount' | 'type' | 'date'>,
    pluggyCategory?: string,
  ) => {
    if (p.date > today) return
    const accountType = p.account_id === 'acc-card' ? 'CREDIT' : 'BANK'
    if (accountType === 'CREDIT' && !hasCredit) return
    const nature = p.nature ?? classifyNature({
      description: p.description,
      type: p.type,
      accountType,
      pluggyCategory,
      hasCreditAccount: hasCredit,
    })
    txs.push(makeTx({ ...p, nature }))
  }

  const salario = [5000, 5050, 5000, 5100, 5000, 5050, 5000]
  const diasSalario = [5, 7, 5, 6, 7, 5, 7]
  const luz = [182.4, 241.9, 305.7, 268.3, 214.5, 197.8]
  const cardMes: Record<string, number> = {}

  FIXTURE_MONTHS.forEach((m, i) => {
    add({ description: 'SALARIO EMPRESA XYZ LTDA', amount: salario[i], type: 'receita', date: dateInMonth(m, diasSalario[i]), category: 'Salário' })
    add({ description: 'ALUGUEL IMOBILIARIA BOA VISTA', amount: 1500, type: 'despesa', date: dateInMonth(m, 10), category: 'Moradia' })
    add({ description: 'NETFLIX.COM', amount: i === 6 ? 44.9 : 39.9, type: 'despesa', date: dateInMonth(m, 12), category: 'Assinaturas' })
    add({ description: 'SPOTIFY AB', amount: 21.9, type: 'despesa', date: dateInMonth(m, 15), category: 'Assinaturas' })
    if (i < luz.length) add({ description: 'ENEL DISTRIBUICAO GOIAS', amount: luz[i], type: 'despesa', date: dateInMonth(m, 20), category: 'Moradia' })
    // assinatura que parou em setembro
    if (i < 4) add({ description: 'ASSINATURA REVISTA TECH', amount: 29.9, type: 'despesa', date: dateInMonth(m, 8), category: 'Assinaturas' })

    // hábito: mercado (4 a 6 vezes por mês), iFood e Uber (novembro com mais pedidos)
    const mercados = 4 + Math.floor(rand() * 3)
    for (let k = 0; k < mercados; k++) {
      add({ description: 'SUPERMERCADO BOM PRECO', amount: Math.round((40 + rand() * 220) * 100) / 100, type: 'despesa', date: dateInMonth(m, 2 + k * 5), category: 'Mercado' })
    }
    const pedidos = m === '2026-11' ? 9 : 4
    for (let k = 0; k < pedidos; k++) {
      add({ description: `IFD*RESTAURANTE ${k + 1}`, amount: Math.round((32 + rand() * 30) * 100) / 100, type: 'despesa', date: dateInMonth(m, 3 + k * 3), category: 'Restaurantes' })
    }
    for (let k = 0; k < 5; k++) {
      add({ description: 'UBER *TRIP HELP.UBER.COM', amount: Math.round((12 + rand() * 25) * 100) / 100, type: 'despesa', date: dateInMonth(m, 4 + k * 5), category: 'Transporte' })
    }

    // própria conta, investimento
    add({ description: 'PIX ENVIADO MESMA TITULARIDADE', amount: 800, type: 'despesa', date: dateInMonth(m, 9), category: 'Transferências' })
    add({ description: 'PIX RECEBIDO MESMA TITULARIDADE', amount: 800, type: 'receita', date: dateInMonth(m, 9), category: 'Transferências', account_id: 'acc-bank-2' })
    add({ description: 'APLICACAO CDB', amount: 500, type: 'despesa', date: dateInMonth(m, 6), category: 'Investimentos' })

    // cartão: parcela 1 a 6 (jun a nov), farmácia, posto
    const compras: { description: string; amount: number; day: number; category: string; n?: number }[] = [
      { description: 'POSTO COMBUSTIVEL', amount: 140 + Math.round(rand() * 30), day: 7, category: 'Transporte' },
      { description: 'POSTO COMBUSTIVEL', amount: 140 + Math.round(rand() * 30), day: 21, category: 'Transporte' },
    ]
    if (i % 2 === 0) compras.push({ description: 'FARMACIA SAUDE', amount: 60 + Math.round(rand() * 40), day: 13, category: 'Saúde' })
    if (i < 6) compras.push({ description: `LOJA ELETRO TUDO PARC ${String(i + 1).padStart(2, '0')}/10`, amount: 250, day: 18, category: 'Compras', n: i + 1 })
    for (const c of compras) {
      if (dateInMonth(m, c.day) > today) continue
      cardMes[m] = (cardMes[m] ?? 0) + toCents(c.amount)
      add({
        description: c.description, amount: c.amount, type: 'despesa', date: dateInMonth(m, c.day), category: c.category,
        account_id: 'acc-card', installment_number: c.n ?? null, installment_total: c.n ? 10 : null,
      })
    }
    // estorno no cartão em novembro (devolução de uma compra de 120)
    if (m === '2026-11') {
      cardMes[m] = (cardMes[m] ?? 0) + toCents(120)
      add({ description: 'CAMISETAS LOJA MODA', amount: 120, type: 'despesa', date: dateInMonth(m, 14), category: 'Compras', account_id: 'acc-card' })
      add({ description: 'ESTORNO COMPRA CAMISETAS LOJA MODA', amount: 120, type: 'receita', date: dateInMonth(m, 19), category: 'Compras', account_id: 'acc-card' })
      cardMes[m] -= toCents(120)
    }
    // fatura: paga no dia 25 com o total do cartão do mês (soma das compras menos estorno)
    if (cardMes[m] && dateInMonth(m, 25) <= today) {
      add({ description: 'PAGAMENTO FATURA CARTAO', amount: fromCents(cardMes[m]), type: 'despesa', date: dateInMonth(m, 25), category: 'Cartão de crédito' })
      add({ description: 'PAGAMENTO RECEBIDO', amount: fromCents(cardMes[m]), type: 'receita', date: dateInMonth(m, 25), category: 'Cartão de crédito', account_id: 'acc-card' })
    }
  })

  // resgate esporádico e ganho extra avulso (lançamentos manuais)
  add({ description: 'RESGATE CDB', amount: 300, type: 'receita', date: '2026-10-20', category: 'Investimentos' })
  add({ description: 'Freela site', amount: 800, type: 'receita', date: '2026-10-22', category: 'Freelance', source: 'manual', external_id: null })
  add({ description: 'Venda de bicicleta', amount: 600, type: 'receita', date: '2026-12-03', category: 'Outros', source: 'manual', external_id: null })

  return txs
}
