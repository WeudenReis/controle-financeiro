// Textos como os bancos mandam de verdade pelo Open Finance (formatos vistos em 15/12/2026,
// aqui só com nomes inventados):
//   Banco do Brasil: "Pix - Enviado 14/12 12:44 MARIA APARECIDA S", "Pix - Recebido 13/12 20:12 00011122233344 Jo"
//   Nubank:          "Transferência enviada pelo Pix|Maria Aparecida", "Transferência Recebida|JOAO P SILVA"
import { diffDays } from './dates'
import { fold } from './normalize'

const PIX_BB = /^pix\s*-\s*(enviado|recebido)\s*(?:\d{1,2}\/\d{1,2})?\s*(?:\d{1,2}:\d{2})?\s*(.*)$/i
const TRANSF_NU = /^transfer[êe]ncia\s+(enviada|recebida)(\s+pelo\s+pix)?\s*\|\s*(.*)$/i
// Banco do Brasil: "TRANSF RECEBIDA 05/12 EMPRESA LTDA", "Transferência recebida 05/12 08:00 EMPRESA LTDA"
const TRANSF_BB = /^transf(?:er[êe]ncia)?\.?\s+(enviada|recebida)()\s*(?:\d{1,2}\/\d{1,2})?\s*(?:\d{1,2}:\d{2})?\s+([^|]+)$/i
const BOLETO = /^(?:pag|pagamento)(?:\s+de)?\s+boleto\s+(.+)$/i
// "DEP DIN ATM 12/11 12:30 AGENCIA CENTRO": dinheiro em mão depositado no caixa. O caixa muda, o que
// importa é ser depósito: um texto só deixa a regra do dono (ex.: "é meu salário") valer para todos.
const DEPOSITO_DINHEIRO = /^DEP(?:OSITO)?\.?\s+(?:EM\s+)?DIN(?:HEIRO)?\b/
const SIGLAS = new Set(['ltda', 's/a', 'sa', 'me', 'epp', 'eireli'])
const PARTICULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])

interface Parsed {
  out: boolean
  pix: boolean
  name: string
  document: string | null
}

function parse(raw: string): Parsed | null {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim()
  const bb = PIX_BB.exec(text)
  const nu = bb ? null : TRANSF_NU.exec(text) || TRANSF_BB.exec(text)
  if (!bb && !nu) return null
  let rest = (bb ? bb[2] : nu![3]) || ''
  // documento de quem mandou (o BB completa com zeros à esquerda e corta o nome)
  const doc = /(?:^|\s)(\d{11,14})(?=\s|$)/.exec(rest)
  if (doc) rest = rest.replace(doc[1], ' ')
  return {
    out: /^enviad/i.test(bb ? bb[1] : nu![1]),
    pix: Boolean(bb || nu![2]),
    name: rest.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim(),
    document: doc ? doc[1].replace(/^0+(?=\d{11})/, '') : null,
  }
}

function titleCase(s: string): string {
  return s
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .map((w, i) => (SIGLAS.has(w) ? w.toUpperCase() : i > 0 && PARTICULAS.has(w) ? w : w.charAt(0).toLocaleUpperCase('pt-BR') + w.slice(1)))
    .join(' ')
}

// Texto limpo para a tela: "Pix para Maria Aparecida S". O que não for Pix ou transferência fica como veio.
// De documento só aparece o final (é dado de outra pessoa).
export function cleanBankDescription(raw: string): string {
  const p = parse(raw)
  if (!p) {
    const text = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (DEPOSITO_DINHEIRO.test(fold(text))) return 'Depósito em dinheiro'
    const boleto = BOLETO.exec(text)
    return boleto ? `Boleto ${titleCase(boleto[1])}` : text
  }
  const who = p.name.length >= 3 ? titleCase(p.name) : p.document ? `documento final ${p.document.slice(-4)}` : ''
  const kind = p.pix ? 'Pix' : 'Transferência'
  if (!who) return `${kind} ${p.pix ? (p.out ? 'enviado' : 'recebido') : p.out ? 'enviada' : 'recebida'}`
  return `${kind} ${p.out ? 'para' : 'de'} ${who}`
}

export interface OwnerIdentity {
  names: string[]
  documents: string[]
}

// O nome que veio no lançamento (cortado e abreviado pelo banco) é o do próprio dono?
// Exige o primeiro nome igual e pelo menos mais um pedaço batendo, na ordem: só o primeiro
// nome não basta (pode ser um xará).
function sameName(candidate: string, owner: string): boolean {
  const tokens = (s: string) => fold(s).replace(/[^A-Z ]+/g, ' ').split(' ').filter(Boolean)
  const c = tokens(candidate)
  const o = tokens(owner)
  if (c.length < 2 || o.length < 2 || c[0] !== o[0]) return false
  let pos = 1
  for (const t of c.slice(1)) {
    const i = o.findIndex((w, k) => k >= pos && w.startsWith(t))
    if (i === -1) return false
    pos = i + 1
  }
  return true
}

// No cartão, o "Pix no crédito" aparece só com o nome de quem recebeu
export function isOwnName(description: string, owner: OwnerIdentity): boolean {
  return owner.names.some((n) => sameName(description, n))
}

interface FundedLike {
  description: string
  type: 'receita' | 'despesa'
  amount_cents: number
  date: string
}

// "Pix no crédito" do Nubank gera três linhas: a compra no cartão (com a taxa), o valor entrando na
// conta e o Pix saindo. O gasto é a compra no cartão; a saída da conta não pode contar de novo.
// Devolve os lançamentos de saída que foram pagos com o cartão.
export function creditFundedOutflows<T extends FundedLike>(txs: T[]): Set<T> {
  const used = new Set<T>()
  for (const t of txs) {
    if (t.type !== 'receita' || !/^VALOR ADICIONADO .*CARTAO DE CREDITO/.test(fold(t.description))) continue
    const out = txs
      .filter((x) => x.type === 'despesa' && x.amount_cents === t.amount_cents && !used.has(x) && Math.abs(diffDays(x.date, t.date)) <= 1)
      .sort((a, b) => Math.abs(diffDays(a.date, t.date)) - Math.abs(diffDays(b.date, t.date)))[0]
    if (out) used.add(out)
  }
  return used
}

// Dinheiro indo de uma conta do dono para outra conta do dono
export function isOwnTransfer(raw: string, owner: OwnerIdentity): boolean {
  const p = parse(raw)
  if (!p) return false
  if (p.document && owner.documents.some((d) => d.replace(/\D/g, '').replace(/^0+(?=\d{11})/, '') === p.document)) return true
  return owner.names.some((n) => sameName(p.name, n))
}

const PREFIXO_TELA = /^(?:(?:PAG|MP|PAGSEGURO|MERCADOPAGO|PAYPAL|SUMUP|IFD|EC|ZIG|STONE|GETNET)\s*\*\s*|DEBITO AUTOMATICO\s+|(?:PAGTO|PGTO|PAG)\s+BOLETO\s+|(?:PAGTO|PGTO)\s+)/i
const PARCELA_NO_FIM = /\s+(?:PARC(?:ELA)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}$/i

// Nome bonito para a tela. Só mexe no que veio todo em maiúsculas (texto de máquina);
// o que o dono ou o banco escreveram normal fica igual. A parcela sai: ela já tem selo próprio.
export function prettyBankText(description: string): string {
  const text = String(description ?? '').replace(/\s+/g, ' ').trim()
  if (!text || text !== text.toLocaleUpperCase('pt-BR') || !/[A-Z]{3}/.test(text)) return text
  const bare = text.replace(PREFIXO_TELA, '').replace(PARCELA_NO_FIM, '').replace(/\s*\*\s*/g, ' ').trim()
  return titleCase(bare || text)
}
