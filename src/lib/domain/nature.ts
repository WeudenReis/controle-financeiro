// Natureza do lançamento: o que entra (ou não) na conta de "recebi" e "gastei".
import type { AccountType, Transaction, TransactionNature, TransactionType } from '@/types/finance'
import { fold } from './normalize'

export interface NatureInput {
  description: string
  type: TransactionType
  accountType: AccountType | null
  pluggyCategory?: string | null
  pluggyCategoryId?: string | null
  hasCreditAccount: boolean
}

// Categorias da Pluggy (docs.pluggy.ai, "Transaction categorization").
// Só o que está CONFIRMADO na documentação é usado como id: 05000000 = "Transfers"
// (genérico demais: inclui transferência para terceiros) e 05080000 = "Transfer - TED".
// Os ids das categorias "Same person transfer", "Credit card payment" e "Investments"
// não constam na página (a árvore lista só os nomes em inglês); por isso o sinal é o NOME
// da categoria (inglês, e a tradução quando conhecida) e a descrição. Não inventamos ids.
const CAT_MESMA_TITULARIDADE = /SAME PERSON TRANSFER|MESMA TITULARIDADE|MESMO TITULAR|MESMA PESSOA|TRANSFER\w* - INTERNAL|TRANSFERENCIA - INTERNA/
const CAT_CARTAO = /CREDIT CARD PAYMENT|PAGAMENTO (?:DE |DO )?CARTAO|PAGAMENTO DE FATURA/
const CAT_INVESTIMENTO =
  /INVESTMENT|FIXED INCOME|MUTUAL FUND|VARIABLE INCOME|PENSION|INVESTIMENTO|RENDA FIXA|RENDA VARIAVEL|FUNDOS? DE INVESTIMENTO|PREVIDENCIA/
// Dividendos e juros recebidos são renda de verdade
const CAT_PROVENTO = /PROCEEDS|DIVIDENDO|PROVENTO/

const DESC_MESMA_TITULARIDADE =
  /MESMA TITULARIDADE|MESMO TITULAR|ENTRE CONTAS|CONTA PROPRIA|PROPRIA CONTA|SUA PROPRIA|MINHA CONTA|TRANSF\w* (?:PARA|P\/) (?:MINHA |SUA )?CONTA/
const DESC_FATURA =
  /PAGAMENTO (?:DE |DA |DO )?FATURA|PAGTO (?:DE |DA )?FATURA|PGTO (?:DE |DA )?FATURA|PAG\.? FATURA|FATURA (?:DO )?CARTAO|PAGAMENTO (?:DE |DO )?CARTAO|PAGAMENTO FAT\b/
const DESC_FATURA_RECEBIDA = /PAGAMENTO RECEBIDO|PAGAMENTO (?:DE |DA )?FATURA|PGTO|PAGTO|PAGAMENTO EFETUADO|PAGAMENTO EM|PAGAMENTO FATURA|OBRIGADO PELO PAGAMENTO/
const DESC_INVESTIMENTO =
  /\b(?:CDB|LCI|LCA|RDB|POUPANCA|TESOURO|APLICACAO|APLIC|RESGATE|COFRINHO|CAIXINHA|PORQUINHO|FUNDOS?|RENDA FIXA|INVESTIMENTO|INVEST)\b/

export function classifyNature(input: NatureInput): TransactionNature {
  const desc = fold(input.description)
  const cat = fold(input.pluggyCategory ?? '')

  // Conta de cartão: crédito é pagamento da fatura ou estorno, nunca renda
  if (input.accountType === 'CREDIT' && input.type === 'receita') {
    return DESC_FATURA_RECEBIDA.test(desc) || CAT_CARTAO.test(cat) ? 'fatura' : 'estorno'
  }

  if (CAT_MESMA_TITULARIDADE.test(cat) || DESC_MESMA_TITULARIDADE.test(desc)) return 'transferencia'

  if (input.type === 'despesa' && (CAT_CARTAO.test(cat) || DESC_FATURA.test(desc))) {
    // Só deixa de ser gasto se as compras do cartão já estão sendo contadas
    return input.hasCreditAccount ? 'fatura' : 'comum'
  }

  if (!CAT_PROVENTO.test(cat) && (CAT_INVESTIMENTO.test(cat) || DESC_INVESTIMENTO.test(desc))) {
    return 'investimento'
  }

  return 'comum'
}

// Lançamento agendado ainda não aconteceu: não conta como recebido nem gasto
export function countsAsIncome(tx: Pick<Transaction, 'nature' | 'type' | 'status'>): boolean {
  return tx.nature === 'comum' && tx.type === 'receita' && tx.status !== 'agendado'
}

export function countsAsExpense(tx: Pick<Transaction, 'nature' | 'type' | 'status'>): boolean {
  return tx.nature === 'comum' && tx.type === 'despesa' && tx.status !== 'agendado'
}
