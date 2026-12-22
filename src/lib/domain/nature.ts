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
  // bancos que têm cartão conectado (ex.: ["Nubank"]): só a fatura DELES deixa de contar como gasto
  creditBanks?: string[]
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

// Dívida do cartão mudando de nome (rotativo, atraso, parcelamento da fatura): as compras já foram
// contadas uma vez. Os juros, multas e IOF vêm em linhas próprias e continuam contando como gasto.
const DESC_DIVIDA_ROLADA = /^(?:SALDO EM (?:ROTATIVO|ATRASO)|CREDITO DE (?:ROTATIVO|ATRASO|PARCELAMENTO)|PARCELAMENTO DE FATURA|ENCERRAMENTO DE DIVIDA)\b/
const DESC_ADM_CARTAO = /ADM(?:INISTRADORA)?\.? (?:DE )?CARTAO|CARTAO DE CRED/
const DESC_DEVOLVIDO = /REJEITAD|DEVOLUCAO|DEVOLVID|ESTORN/
const DESC_ENCARGO = /^(?:JUROS|MULTA|IOF|ENCARGOS?)\b/

function bankAliases(bank: string): string[] {
  const b = fold(bank).trim()
  return b === 'NUBANK' ? ['NUBANK', 'NU PAGAMENTOS'] : b ? [b] : []
}

const GENERICO =
  /\b(?:PAGAMENTOS?|PAGTO|PGTO|PAG|DE|DA|DO|FATURA|FAT|CARTAO|CRED|CREDITO|BOLETO|DEBITO|AUTOMATICO|EM|PIX|ENVIADO|TITULO|COBRANCA|MASTERCARD|VISA|ELO|LTDA|SA|S|A)\b/g

// A fatura paga é de um cartão que NÃO está conectado? Aí o pagamento é o próprio gasto.
function isOtherCardBill(desc: string, creditBanks: string[]): boolean {
  if (creditBanks.some((b) => bankAliases(b).some((a) => desc.includes(a)))) return false
  const named = desc.replace(/[^A-Z ]+/g, ' ').replace(GENERICO, ' ').replace(/\s+/g, ' ').trim()
  return named.length >= 3
}

// Categoria que o texto do lançamento já entrega, melhor que a sugerida pela Pluggy (ou null).
export function categoryFromDescription(description: string, type: TransactionType): string | null {
  const desc = fold(description)
  if (type !== 'despesa') return null
  if (DESC_ENCARGO.test(desc)) return 'Juros e multas'
  if (DESC_FATURA.test(desc) || DESC_ADM_CARTAO.test(desc)) return 'Cartão de crédito'
  return null
}

export function classifyNature(input: NatureInput): TransactionNature {
  const desc = fold(input.description)
  const cat = fold(input.pluggyCategory ?? '')

  if (input.accountType === 'CREDIT' && DESC_DIVIDA_ROLADA.test(desc)) return 'fatura'

  // Conta de cartão: crédito é pagamento da fatura ou estorno, nunca renda
  if (input.accountType === 'CREDIT' && input.type === 'receita') {
    return DESC_FATURA_RECEBIDA.test(desc) || CAT_CARTAO.test(cat) ? 'fatura' : 'estorno'
  }

  if (CAT_MESMA_TITULARIDADE.test(cat) || DESC_MESMA_TITULARIDADE.test(desc)) return 'transferencia'

  // Pix que voltou ou compra devolvida na conta: abate do gasto, não é renda
  if (input.accountType === 'BANK' && input.type === 'receita' && DESC_DEVOLVIDO.test(desc)) return 'estorno'

  const creditBanks = input.creditBanks ?? []
  const toCardIssuer = creditBanks.some((b) => bankAliases(b).some((a) => desc.includes(a)))
  if (
    input.accountType !== 'CREDIT' &&
    input.type === 'despesa' &&
    (CAT_CARTAO.test(cat) || DESC_FATURA.test(desc) || DESC_ADM_CARTAO.test(desc) || toCardIssuer)
  ) {
    // Só deixa de ser gasto se as compras DESSE cartão já estão sendo contadas
    if (!input.hasCreditAccount) return 'comum'
    return isOtherCardBill(desc, creditBanks) ? 'comum' : 'fatura'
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

// Gasto com data marcada que vai sair da conta: o que ele tirou da soma não é conta a pagar, e parcela futura do cartão
// já vem dentro da fatura.
export function isScheduledBill(tx: Pick<Transaction, 'nature' | 'type' | 'status' | 'account_id'>, cards: ReadonlySet<string>): boolean {
  return tx.status === 'agendado' && tx.type === 'despesa' && tx.nature === 'comum' && !(tx.account_id && cards.has(tx.account_id))
}
