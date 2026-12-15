// O que o NOME de quem recebeu já entrega. A Pluggy só diz "foi Pix", e maquininha ou loja pequena chega
// em "Serviços" ou "Compras"; o nome costuma dizer mais. Conservador: palavra inteira ou começo de palavra.
import type { TransactionType } from '@/types/finance'
import { fold } from './normalize'

const WORDS: Array<[string, RegExp]> = [
  // antes de Mercado: "99 Food" é comida, "99 Tecnologia" é corrida
  [
    'Alimentação',
    /\b(?:IFOOD|99 ?FOOD|MC ?DONALD|BURGER|BURGUER|HAMBURG|BOB'?S|SUBWAY|HABIB|GIRAFFAS|SPOLETO|LANCH|RESTAURANT|PIZZ|ESFIH|ESFIRR|PASTEL|PASTEIS|PAMONH|PADARIA|PANIFIC|CONFEITARIA|DOCERIA|BRIGADEIR|ACAI|SORVET|GELAT|SUSHI|TEMAKI|GURUME|GOURMET|CHURRASC|ESPET|MARMIT|CANTINA|BISTRO|CAFETERIA|COFFEE|CAFE\b|BOTECO|CHOPP|CHOPERIA|CERVEJ|JABUTICAB|STEAKHOUSE|FOOD)|BURGER\b|\bBAR\b/,
  ],
  ['Mercado', /\b(?:SUPERMERC|HIPERMERC|MINI ?MERC|MERCADINHO|MERCEARIA|ATACAD|HORTIFRUT|SACOLAO|ACOUGUE|EMPORIO|QUITANDA|CARREFOUR|ASSAI|BRETAS)/],
  ['Transporte', /\b(?:AUTO ?POSTO|POSTO|COMBUSTIV|GASOLINA|IPIRANGA|SHELL|UBER|99 ?(?:TECNOLOGIA|APP|POP|TAXI)|ESTACIONAMENT|ESTAPAR|PEDAGIO|SEM PARAR|LAVA ?JATO|AUTO ?PECAS|BORRACHARIA|OFICINA)/],
  ['Saúde', /\b(?:FARMAC|DROGARIA|DROGASIL|DROGA ?RAIA|PAGUE MENOS|ODONTO|DENTAL|CLINICA|LABORATORIO|HOSPITAL|OTICA)/],
  ['Educação', /\b(?:UNIVERSIT|UNIVERSIDADE|FACULDADE|COLEGIO|ESCOLA|LIVRARIA)/],
  ['Lazer', /\b(?:INGRESSO|CINEMA|CINEMARK|CINEPOLIS|TEATRO|STEAM ?GAMES)/],
  ['Vestuário', /\b(?:CALCADOS|MODAS|RENNER|RIACHUELO|ROUPAS)/],
  ['Impostos e taxas', /\b(?:DETRAN|RECEITA FEDERAL|PREFEITURA|SEFAZ)/],
  ['Compras', /\b(?:SHPP|SHOPEE|SHEIN|ALIEXPRESS|MERCADO ?LIVRE|AMERICANAS|MAGAZINE|MAGALU|KABUM|FLORICULTURA|FLORES|PAPELARIA)/],
]

// Categorias que dizem pouco: o nome do lugar pode trocar por uma melhor
export const VAGUE_CATEGORIES = ['Pix e transferências', 'Serviços', 'Outros', 'Compras']

export function categoryFromMerchant(description: string, type: TransactionType): string | null {
  if (type !== 'despesa') return null
  const text = fold(description)
  for (const [category, re] of WORDS) if (re.test(text)) return category
  return null
}

// Os bancos cortam o nome em tamanhos diferentes ("JOAO PER", "JOAO PEREIRA DA SIL"): é a mesma pessoa
// quando a chave mais curta é o começo da mais longa. Exige dois nomes e 10 letras para não juntar xarás.
export function sameParty(keyA: string, keyB: string): boolean {
  if (keyA === keyB) return true
  const [short, long] = keyA.length <= keyB.length ? [keyA, keyB] : [keyB, keyA]
  return short.length >= 10 && short.includes(' ') && long.startsWith(short)
}

// Nome cortado só acontece em Pix e transferência; em loja, "começa igual" pode ser outra coisa.
export function isPersonTransfer(description: string): boolean {
  return /^(?:Pix|Transferência) (?:para|de) /.test(description)
}
