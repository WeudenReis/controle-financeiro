// Lembretes: quando toca, quando toca de novo e como isso se escreve. Só contas, sem banco nem tela.
import type { Reminder, ReminderRule } from '@/types/finance'
import { addDays, addMonthsToDate, diffDays, isoToBRDate, monthKey, todayBR } from './dates'

export const MIN = 60_000
const DAY_MIN = 1440
// o despertador chama de novo a cada minuto, por este tempo
export const ALARM_RINGS = 10
// "insistir até eu concluir" para depois de um dia
const INSIST_FOR_MIN = DAY_MIN
export const REPEAT_MIN_MINUTES = 5
export const REMINDER_TEXT_MAX = 300

// Brasília não tem horário de verão desde 2019: o fuso é sempre -3.
const midnight = (day: string) => Date.parse(`${day}T00:00:00-03:00`)
export const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const instant = (day: string, hhmm: string) => new Date(midnight(day) + minutesOf(hhmm) * MIN)
const minuteOfDay = (t: number) => Math.floor((t - midnight(isoToBRDate(new Date(t).toISOString()))) / MIN)
export const clockOf = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

export const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay()
// semanas contadas de segunda a domingo
const weekOf = (day: string) => Math.floor((diffDays('1970-01-01', day) + 3) / 7)

function inWindow(t: number, r: ReminderRule): boolean {
  if (!r.from || !r.to) return true
  const [m, a, b] = [minuteOfDay(t), minutesOf(r.from), minutesOf(r.to)]
  return a <= b ? m >= a && m <= b : m >= a || m <= b
}

// O primeiro aviso da regra depois de `after`; null = acabou.
export function nextAfter(r: ReminderRule, after: Date): Date | null {
  const at = Date.parse(r.at)
  const past = after.getTime()
  const day = isoToBRDate(r.at)
  const fits = (t: number) => (r.until && isoToBRDate(new Date(t).toISOString()) > r.until ? null : new Date(t))
  if (!r.every || !r.unit) return at > past ? new Date(at) : null

  if (r.unit === 'minute' || r.unit === 'hour') {
    const step = r.every * (r.unit === 'hour' ? 60 : 1) * MIN
    let k = past < at ? 0 : Math.floor((past - at) / step) + 1
    // fora do horário permitido: pula para a próxima abertura (no máximo um ano de dias)
    for (let i = 0; i < 366; i++) {
      const t = at + k * step
      if (inWindow(t, r)) return fits(t)
      const open = midnight(isoToBRDate(new Date(t).toISOString())) + minutesOf(r.from!) * MIN
      const next = open > t ? open : open + DAY_MIN * MIN
      k = Math.max(k + 1, Math.ceil((next - at) / step))
    }
    return null
  }

  const time = at - midnight(day)
  const on = (d: string) => midnight(d) + time
  if (r.unit === 'day') {
    let k = past < at ? 0 : Math.floor((past - at) / (r.every * DAY_MIN * MIN))
    while (on(addDays(day, k * r.every)) <= past) k++
    return fits(on(addDays(day, k * r.every)))
  }
  if (r.unit === 'week') {
    const days = r.weekdays.length > 0 ? r.weekdays : [weekdayOf(day)]
    let d = past < at ? day : isoToBRDate(new Date(past).toISOString())
    for (let i = 0; i <= 7 * (r.every + 1); i++, d = addDays(d, 1)) {
      const t = on(d)
      if (t > past && t >= at && days.includes(weekdayOf(d)) && (weekOf(d) - weekOf(day)) % r.every === 0) return fits(t)
    }
    return null
  }
  const step = r.every * (r.unit === 'year' ? 12 : 1)
  let k = 0
  if (past >= at) {
    const [a, b] = [monthKey(day), monthKey(isoToBRDate(new Date(past).toISOString()))]
    k = Math.max(0, Math.floor(((Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5))) / step))
    while (on(addMonthsToDate(day, k * step)) <= past) k++
  }
  return fits(on(addMonthsToDate(day, k * step)))
}

// ── Andamento ──
export type ReminderState = Pick<Reminder, 'next_at' | 'due_at' | 'ring_at' | 'done_at' | 'rings'>
type Kind = ReminderRule & Pick<Reminder, 'alarm' | 'insist'>

const iso = (d: Date | null) => d?.toISOString() ?? null
const earliest = (...all: (string | null)[]) => all.filter((x): x is string => x !== null).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null

// Recém-criado ou alterado. Repetição que começou no passado segue do próximo; uma vez só no passado: null (não toca).
export function begin(r: ReminderRule, now: Date): ReminderState | null {
  const at = Date.parse(r.at)
  // o minuto que está correndo ainda vale
  const from = at >= now.getTime() - MIN ? new Date(at - 1) : now
  const next = iso(nextAfter(r, from))
  return next ? { next_at: next, due_at: null, ring_at: next, done_at: null, rings: 0 } : null
}

// De quanto em quanto tempo chama de novo enquanto não conclui, e quantas vezes.
function again(r: Kind): { every: number; times: number } | null {
  if (r.alarm) return { every: 1, times: ALARM_RINGS }
  return r.insist ? { every: r.insist, times: Math.floor(INSIST_FOR_MIN / r.insist) } : null
}

// Chegou a hora (de tocar, de insistir ou do adiado).
export function ring(r: Kind, s: ReminderState, now: Date): ReminderState {
  const fresh = s.next_at !== null && Date.parse(s.next_at) <= now.getTime()
  const next_at = fresh ? iso(nextAfter(r, now)) : s.next_at
  const rings = fresh ? 1 : s.rings + 1
  const more = again(r)
  // no minuto cheio: o relógio do servidor confere de minuto em minuto
  const base = Math.floor(now.getTime() / MIN) * MIN
  const retry = more && rings < more.times ? new Date(base + more.every * MIN).toISOString() : null
  return { next_at, due_at: fresh ? s.next_at : (s.due_at ?? now.toISOString()), ring_at: earliest(next_at, retry), done_at: null, rings }
}

// Concluir: some o que tocou; a repetição continua. Antes da hora, pula a próxima.
// Acabou de vez: `ring_at` fica como estava (concluído não toca), para reabrir não perder um adiamento.
export function finish(r: ReminderRule, s: ReminderState, now: Date): ReminderState {
  const next_at = s.due_at || !s.next_at ? s.next_at : iso(nextAfter(r, new Date(s.next_at)))
  return { next_at, due_at: null, ring_at: next_at ?? s.ring_at, done_at: next_at ? null : now.toISOString(), rings: 0 }
}

export function snooze(s: ReminderState, until: Date, now: Date): ReminderState {
  return { ...s, due_at: s.due_at ?? now.toISOString(), ring_at: earliest(s.next_at, until.toISOString()), done_at: null, rings: 0 }
}

// Voltou (reaberto, item desmarcado, linha desfeita, nota recuperada). O que passou nesse meio tempo fica atrasado,
// sem tocar de surpresa; o adiado que ainda não chegou continua valendo.
export function resume(r: ReminderRule, s: ReminderState, now: Date): ReminderState {
  const later = s.ring_at && Date.parse(s.ring_at) > now.getTime() ? s.ring_at : null
  const next = s.next_at ?? (s.done_at && !r.every ? r.at : null)
  if (next && Date.parse(next) > now.getTime()) return { ...s, next_at: next, ring_at: earliest(next, later), done_at: null, rings: 0 }
  const after = iso(nextAfter(r, now))
  // repetição que já terminou: sem próxima hora, ele volta como atrasado
  const due = next ?? s.due_at ?? (after ? null : (s.done_at ?? now.toISOString()))
  return { next_at: after, due_at: due, ring_at: earliest(after, later), done_at: null, rings: 0 }
}

// ── Texto ──
export const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const
const UNIT: Record<NonNullable<ReminderRule['unit']>, [string, string]> = {
  minute: ['minuto', 'minutos'],
  hour: ['hora', 'horas'],
  day: ['dia', 'dias'],
  week: ['semana', 'semanas'],
  month: ['mês', 'meses'],
  year: ['ano', 'anos'],
}
const listed = (a: string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} e ${a.at(-1)}`)
export const WORKDAYS = [1, 2, 3, 4, 5]
export const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d))

// "Todo dia", "A cada 2 horas, das 08:00 às 22:00", "Toda segunda e quarta"; '' = não repete
export function repeatText(r: ReminderRule): string {
  if (!r.every || !r.unit) return ''
  const day = isoToBRDate(r.at)
  const [one, many] = UNIT[r.unit]
  const window = r.from && r.to ? `, das ${r.from} às ${r.to}` : ''
  const end = r.until ? `, até ${r.until.split('-').reverse().join('/')}` : ''
  const every = r.every === 1 ? '' : `A cada ${r.every} ${many}`
  let text: string
  if (r.unit === 'minute' || r.unit === 'hour') text = (every || `A cada ${one}`) + window
  else if (r.unit === 'day') text = every || 'Todo dia'
  else if (r.unit === 'week') {
    // de segunda a domingo
    const days = [...(r.weekdays.length > 0 ? r.weekdays : [weekdayOf(day)])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    const names = sameDays(days, WORKDAYS) ? 'dias úteis' : listed(days.map((d) => WEEKDAYS[d]))
    if (days.length === 7) text = every || 'Todo dia'
    else if (every) text = `${every}, ${names}`
    else text = names === 'dias úteis' ? 'Dias úteis' : `${days[0] === 0 || days[0] === 6 ? 'Todo' : 'Toda'} ${names}`
  } else if (r.unit === 'month') text = `${every || 'Todo mês'}, dia ${Number(day.slice(8))}`
  else text = `${every || 'Todo ano'}, em ${new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
  return text + end
}

// "Hoje, 14:30", "Amanhã, 09:00", "Sexta, 09:00", "5 de janeiro, 09:00"
export function whenText(at: string, now: Date = new Date()): string {
  const [day, today] = [isoToBRDate(at), todayBR(now)]
  const n = diffDays(today, day)
  const name = WEEKDAYS[weekdayOf(day)]
  const label =
    n === 0
      ? 'Hoje'
      : n === 1
        ? 'Amanhã'
        : n === -1
          ? 'Ontem'
          : n > 1 && n < 7
            ? name[0].toUpperCase() + name.slice(1)
            : new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })
  return `${label}, ${clockOf(at)}`
}

// ── Lista ──
export type ReminderGroup = 'late' | 'today' | 'tomorrow' | 'later' | 'done'
export const GROUP_LABEL: Record<ReminderGroup, string> = { late: 'Agora', today: 'Hoje', tomorrow: 'Amanhã', later: 'Depois', done: 'Concluídos' }

// null = não aparece (a linha dele foi apagada)
export function groupOf(r: Reminder, now: Date = new Date()): ReminderGroup | null {
  if (r.hold === 'gone') return null
  if (r.done_at || r.hold === 'done') return 'done'
  if (r.due_at) return 'late'
  const at = r.ring_at ?? r.next_at
  if (!at) return 'done'
  const n = diffDays(todayBR(now), isoToBRDate(at))
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : 'later'
}

export const isOpen = (r: Reminder) => !r.done_at && !r.hold
// a hora que a tela mostra: a que passou, se espera ser concluído; senão a próxima
export const shownAt = (r: Reminder) => r.due_at ?? r.next_at ?? r.at

export function groupReminders(list: Reminder[], now: Date = new Date()): { group: ReminderGroup; items: Reminder[] }[] {
  return (Object.keys(GROUP_LABEL) as ReminderGroup[])
    .map((group) => {
      const items = list.filter((r) => groupOf(r, now) === group)
      const key = (r: Reminder) => (group === 'done' ? (r.done_at ?? '') : shownAt(r))
      items.sort((a, b) => (group === 'done' ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b))) || a.id.localeCompare(b.id))
      return { group, items }
    })
    .filter((g) => g.items.length > 0)
}

// Sugestões de um toque ao criar.
export function suggestions(now: Date): { label: string; at: Date }[] {
  const today = todayBR(now)
  const tomorrow = addDays(today, 1)
  const night = instant(today, '20:00')
  let monday = tomorrow
  while (weekdayOf(monday) !== 1) monday = addDays(monday, 1)
  // arredonda para cima, de 5 em 5 minutos
  const hour = new Date(Math.ceil((now.getTime() + 60 * MIN) / (5 * MIN)) * 5 * MIN)
  return [
    { label: 'Em 1 hora', at: hour },
    ...(night.getTime() - now.getTime() > 90 * MIN ? [{ label: 'Hoje à noite', at: night }] : []),
    { label: 'Amanhã cedo', at: instant(tomorrow, '09:00') },
    ...(monday !== tomorrow ? [{ label: 'Segunda', at: instant(monday, '09:00') }] : []),
  ]
}
