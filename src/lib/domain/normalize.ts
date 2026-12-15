// Chave estável para agrupar "o mesmo lugar" (recorrência, regras de categoria).

// Maiúsculas e sem acento
export function fold(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
}

const PARCELA = /\bPARC(?:ELA)?\.?\s*\d{1,2}\s*(?:\/|DE)\s*\d{1,2}\b/gi
const DATA_COM_ANO = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g
const FRACAO = /\b\d{1,2}\s*\/\s*\d{1,2}\b/g
const HORA = /\b\d{1,2}:\d{2}(?::\d{2})?\b/g
const PALAVRA_PARCELA = /\bPARC(?:ELA)?S?\b\.?/gi

// Tira marca de parcela, datas e horas (mantém acento e caixa originais)
export function stripNoise(raw: string): string {
  return String(raw ?? '')
    .replace(PARCELA, ' ')
    .replace(DATA_COM_ANO, ' ')
    .replace(FRACAO, ' ')
    .replace(HORA, ' ')
    .replace(PALAVRA_PARCELA, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Prefixos de adquirente (com asterisco)
const ADQUIRENTE = /^(?:PAG|MP|PAGSEGURO|PAGSEG|MERCADOPAGO|MERCADO PAGO|PAYPAL|SUMUP|IZ|EC|ZIG|STONE|CIELO|GETNET)\*/
// Prefixos de meio de pagamento que não dizem onde foi
const MEIO =
  /^(?:PIX (?:ENVIADO|RECEBIDO|ENVIADA|RECEBIDA)|TRANSFERENCIA (?:ENVIADA|RECEBIDA)(?: PELO PIX)?|(?:PIX|TRANSFERENCIA) (?:PARA|DE)|COMPRA NO DEBITO|COMPRA NO CREDITO|COMPRA (?:DE )?CARTAO(?: DE (?:DEBITO|CREDITO))?|COMPRA (?:DEBITO|CREDITO)|DEBITO AUTOMATICO|TRANSFERENCIA|TRANSF|BOLETO|PIX|TED|DOC|PGTO|PAGTO)\b[\s\-:*|]*/

export function normalizeDescription(description: string, merchant?: string | null): string {
  const fallback = fold(description).replace(/\s+/g, ' ').trim()
  const base = merchant && merchant.trim() ? merchant : description

  let s = fold(stripNoise(base))
  s = s.replace(/\s*\*\s*/g, '*').trim()

  // iFood aparece como "IFD*NOME DO RESTAURANTE": o hábito é no iFood, não no restaurante
  if (/^(?:IFD|IFOOD)\b/.test(s)) return 'IFOOD'

  for (let i = 0; i < 4; i++) {
    const before = s
    s = s.replace(ADQUIRENTE, '').replace(MEIO, '').trim()
    if (s === before) break
  }
  if (/^(?:IFD|IFOOD)\b/.test(s)) return 'IFOOD'

  // quem só aparece pelo fim do documento (ver bank-description.ts)
  const doc = /^DOCUMENTO FINAL \d{4}$/.exec(s)
  if (doc) return doc[0]

  const tokens = s
    .replace(/[^A-Z0-9.]+/g, ' ')
    .split(' ')
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter((t) => t && !/^[\d.]+$/.test(t))

  // Uber (corridas) vira uma chave só; Uber Eats continua separado
  if (tokens[0] === 'UBER' && tokens[1] !== 'EATS') return 'UBER'

  const key = tokens.join(' ').trim()
  return key || fallback || 'SEM DESCRICAO'
}
