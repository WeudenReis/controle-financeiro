// Datas de lançamento são sempre 'YYYY-MM-DD' no fuso de Brasília.
// Nunca usar toISOString().slice(0, 10): à noite no Brasil já é o dia seguinte em UTC.

const TZ = 'America/Sao_Paulo'

const DAY_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// Dia de hoje em Brasília
export function todayBR(now: Date = new Date()): string {
  return DAY_FMT.format(now)
}

// Converte um instante ISO (ex.: "2026-07-01T01:30:00.000Z") no dia em Brasília.
// Se já vier só a data ('YYYY-MM-DD'), devolve como está.
export function isoToBRDate(iso: string): string {
  const s = String(iso)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s.slice(0, 10)
  return DAY_FMT.format(d)
}

// 'YYYY-MM-DD' -> 'YYYY-MM'
export function monthKey(date: string): string {
  return String(date).slice(0, 7)
}

// Soma (ou subtrai) meses de uma chave 'YYYY-MM'
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return `${ny}-${String(nm).padStart(2, '0')}`
}

// "dezembro de 2026"
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15, 12)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// Soma dias a uma data 'YYYY-MM-DD'
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n, 12))
  return t.toISOString().slice(0, 10)
}

// Diferença em dias entre duas datas 'YYYY-MM-DD' (b - a)
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000)
}
