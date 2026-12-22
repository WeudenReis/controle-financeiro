// Contas escritas na nota, como no Notas do Mac: "250 + 130,50 =" mostra o resultado ao lado, e
// "Diária = 120" vale como nome nas outras linhas. Nada de eval: um leitor pequeno que só entende
// números, + - x / %, parênteses, R$ e os nomes definidos na própria nota.

import { plain } from './notes'

const NUMBER = /^(?:R\$\s*)?(\d[\d.]*(?:,\d+)?)/i
const NAME = /^\p{L}[\p{L}\p{N} _]{0,39}$/u
const LETTER = /[\p{L}\p{N}_]/u
const DAY = /^\d{1,2}\/\d{1,2}$/
const FULL_DATE = /^\d{1,2}\/\d{1,2}\/\d{2,4}(?!\d)/
const LINE_MAX = 200

// "1.554,32" e "1.500" são milhares; "10.5" e "0.125" são decimais; "12.34,5" não é número
function toNumber(s: string): number {
  if (s.includes(',')) return /^(\d+|\d{1,3}(\.\d{3})+),\d+$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : NaN
  return Number(/^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s)
}

// "Mercado 250 + 130 =": o que vem antes da conta só pode ser palavra. Com número ou sinal no meio, um pedaço da
// conta ficaria de fora e o resultado sairia errado: melhor não mostrar nada. Terminou em ":", é um rótulo.
function isLabel(s: string): boolean {
  if (!s.trim()) return true
  if (/:\s*$/.test(s)) return !/[+*×✕÷=%()]/.test(s)
  const words = s.replace(/(?<=\p{L})-(?=\p{L})/gu, '')
  return !/[\d+\-−*×✕/÷%()=]/.test(words) && !/(^|\s)x(\s|$)/i.test(words)
}

// percent: "10%" continua sendo porcentagem quando passa por um nome
interface Part {
  n: number
  percent: boolean
}
interface Amount extends Part {
  money: boolean
}
type Names = { list: string[]; value: (name: string) => Amount | null }

const lower = (s: string) =>
  s.replace(/./gsu, (c) => {
    const l = c.toLowerCase()
    return l.length === c.length ? l : c
  })

// O nome mais comprido que começa ali. Sem acento também vale, mas entre "Vovó" e "Vovô" só decide quem está escrito igual.
function nameAt(rest: string, list: string[]): string | null {
  const flat = plain(rest)
  const hits = list.filter((n) => flat.startsWith(plain(n)) && !LETTER.test(rest[n.length] ?? ''))
  const longest = hits.filter((n) => n.length === hits[0].length)
  return longest.find((n) => lower(rest).startsWith(n)) ?? (longest.length === 1 ? longest[0] : null)
}

class Reader {
  private at = 0
  private money = false
  operations = 0
  // onde apareceram nomes: [início, fim, nome]
  readonly used: [number, number, string][] = []

  constructor(
    private readonly s: string,
    private readonly names: Names,
  ) {}

  read(): Amount | null {
    const v = this.sum()
    this.skip()
    return !v || !Number.isFinite(v.n) || this.at < this.s.length ? null : { ...v, money: this.money }
  }

  private skip() {
    while (/\s/.test(this.s[this.at] ?? '')) this.at++
  }
  private take(chars: string): string | null {
    this.skip()
    const c = this.s[this.at]
    if (c === undefined || !chars.includes(c)) return null
    this.at++
    return c
  }
  // "x" só é vezes quando não começa uma palavra: "3 x 50", "Diária x Dias"
  private times(): boolean {
    if (this.take('*×✕')) return true
    if (!/[xX]/.test(this.s[this.at] ?? '') || /\p{L}/u.test(this.s[this.at + 1] ?? '')) return false
    this.at++
    return true
  }

  private name(): Part | null {
    const hit = nameAt(this.s.slice(this.at), this.names.list)
    const v = hit && this.names.value(hit)
    if (!hit || !v) return null
    this.used.push([this.at, this.at + hit.length, hit])
    this.at += hit.length
    this.money ||= v.money
    return { n: v.n, percent: v.percent }
  }

  private atom(): Part | null {
    if (this.take('-−')) {
      const v = this.atom()
      return v && { ...v, n: -v.n }
    }
    let v: Part | null
    if (this.take('(')) {
      const inner = this.sum()
      if (!inner || !this.take(')')) return null
      v = inner
    } else {
      this.skip()
      const rest = this.s.slice(this.at)
      if (FULL_DATE.test(rest)) return null
      const m = NUMBER.exec(rest)
      if (m) {
        const n = toNumber(m[1])
        if (!Number.isFinite(n)) return null
        this.at += m[0].length
        this.money ||= /^R\$/i.test(m[0])
        v = { n, percent: false }
      } else v = this.name()
    }
    return v && { n: v.n, percent: !!this.take('%') || v.percent }
  }

  private product(): Part | null {
    let left = this.atom()
    for (;;) {
      if (!left) return null
      const by = this.times() ? '*' : this.take('/÷') ? '/' : null
      if (!by) return left
      const right = this.atom()
      if (!right) return null
      this.operations++
      const a = left.percent ? left.n / 100 : left.n
      const b = right.percent ? right.n / 100 : right.n
      left = { n: by === '*' ? a * b : a / b, percent: false }
    }
  }

  private sum(): Part | null {
    let total = this.product()
    for (;;) {
      if (!total) return null
      const op = this.take('+-−')
      if (!op) return total
      const right = this.product()
      if (!right) return null
      this.operations++
      // "200 - 10%" tira 10% de 200; "5% + 5%" são 10%
      const both = total.percent && right.percent
      const left: number = total.percent && !both ? total.n / 100 : total.n
      const by = right.percent && !both ? (left * right.n) / 100 : right.n
      total = { n: op === '+' ? left + by : left - by, percent: both }
    }
  }
}

function show({ n, money, percent }: Amount): string {
  // a soma de centavos em ponto flutuante não pode aparecer como 0,30000000000000004
  const clean = Math.round((n + Number.EPSILON * Math.sign(n)) * 1e9) / 1e9
  const size = Math.abs(clean)
  const digits = money ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : size < 0.01 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 4 }
  const text = size.toLocaleString('pt-BR', digits)
  return `${clean < 0 && /[1-9]/.test(text) ? '-' : ''}${money ? 'R$ ' : ''}${text}${percent ? '%' : ''}`
}

export interface MathLine {
  // o que aparece depois do "=" que fecha a linha; null = não há conta pedida
  result: string | null
  // trechos da linha que são nomes usados em alguma conta: [início, fim]
  names: [number, number][]
}

interface Definition {
  name: string
  line: number
  // começo do nome e da conta dentro da linha
  at: number
  from: number
  expr: string
}

export function noteMath(lines: string[]): MathLine[] {
  const out = lines.map((): MathLine => ({ result: null, names: [] }))
  const parts = lines.map((l) => (l.length <= LINE_MAX && l.includes('=') ? l.split('=') : null))

  const definitions: Definition[] = []
  parts.forEach((p, line) => {
    if (!p || p.length > 3 || !p[1].trim()) return
    const name = p[0].trim()
    if (!NAME.test(name) || DAY.test(p[1].trim())) return
    definitions.push({ name: lower(name).replace(/\s+/g, ' '), line, at: p[0].length - p[0].trimStart().length, from: p[0].length + 1, expr: p[1] })
  })
  const list = Array.from(new Set(definitions.map((d) => d.name))).sort((a, b) => b.length - a.length)

  const values = new Map<Definition, Amount | null>()
  const reading = new Set<Definition>()
  const usedNames = new Set<Definition>()
  // o valor mais recente acima da linha; se só existir embaixo, vale o de baixo
  const find = (name: string, line: number) => {
    const all = definitions.filter((d) => d.name === name && d.line !== line)
    return all.filter((d) => d.line < line).pop() ?? all[0]
  }
  const namesFor = (line: number): Names => ({ list, value: (n) => { const d = find(n, line); return d ? valueOf(d) : null } })
  function valueOf(d: Definition): Amount | null {
    const known = values.get(d)
    if (known !== undefined) return known
    if (reading.has(d)) return null // um nome que depende dele mesmo
    reading.add(d)
    const v = new Reader(d.expr, namesFor(d.line)).read()
    reading.delete(d)
    values.set(d, v)
    return v
  }
  const mark = (line: number, from: number, used: Reader['used']) => {
    for (const [a, b, n] of used) {
      const d = find(n, line)
      if (d) usedNames.add(d)
      out[line].names.push([from + a, from + b])
    }
  }

  for (const d of definitions) {
    if (!valueOf(d)) continue
    const r = new Reader(d.expr, namesFor(d.line))
    const v = r.read()
    mark(d.line, d.from, r.used)
    const p = parts[d.line]!
    if (v && p.length === 3 && !p[2].trim() && (r.operations > 0 || r.used.length > 0)) out[d.line].result = show(v)
  }
  parts.forEach((p, line) => {
    if (!p || p.length !== 2 || p[1].trim()) return
    const text = p[0]
    for (let at = 0; at < text.length; at++) {
      if (/\s/.test(text[at]) || (at > 0 && !/\s/.test(text[at - 1]))) continue
      const before = text.slice(0, at)
      const tail = text.slice(at)
      if (DAY.test(tail.trim())) return
      // "Uber - 25,90 - 14,10": o traço depois da palavra não é sinal de menos
      if (!isLabel(before) || (/^[-−]/.test(tail) && !/^\s*$|:\s*$/.test(before))) continue
      const r = new Reader(tail, namesFor(line))
      const v = r.read()
      if (!v || r.operations === 0) continue
      // "Conta 2 + 50 =" com "Conta 2 = 100 reais": o 2 é do nome, não da conta
      if (Array.from(before.matchAll(/[\p{L}\p{N}_]+/gu)).some((w) => w.index + (nameAt(text.slice(w.index), list)?.length ?? 0) > at)) return
      out[line].result = show(v)
      mark(line, at, r.used)
      return
    }
  })
  for (const d of usedNames) out[d.line].names.unshift([d.at, d.at + d.name.length])
  return out
}
