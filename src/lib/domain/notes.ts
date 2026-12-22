// Lista de notas como no Notas do Mac: grupos por data, ordem e o jeito de escrever a data de cada linha.
import type { NoteSummary } from '@/types/finance'
import { diffDays, isoToBRDate } from './dates'

// Formatos que o editor sabe ler. Um aparelho com o app antigo aberto apagaria da nota o que não conhece (tabela,
// marca-texto, lembrete): o servidor só conversa com quem está na mesma versão. Subir quando o editor ganhar um
// formato ou atributo novo.
export const NOTE_FORMAT = 3

export type NoteSort = 'edited' | 'created' | 'title'

export interface NoteGroup {
  label: string
  notes: NoteSummary[]
}

const TZ = 'America/Sao_Paulo'
const upper = (s: string) => s[0].toUpperCase() + s.slice(1)
const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })

export const noteDate = (n: Pick<NoteSummary, 'edited_at' | 'created_at'>, sort: NoteSort) => (sort === 'created' ? n.created_at : n.edited_at)

function labelOf(day: string, today: string): string {
  const n = diffDays(day, today)
  if (n <= 0) return 'Hoje'
  if (n === 1) return 'Ontem'
  if (n <= 7) return '7 Dias Anteriores'
  if (n <= 30) return '30 Dias Anteriores'
  const [y, m] = day.split('-').map(Number)
  if (y !== Number(today.slice(0, 4))) return String(y)
  return upper(new Date(Date.UTC(y, m - 1, 15, 12)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' }))
}

// Data na linha da lista: "14:32", "Ontem", "Segunda-feira", "20/12/2026"
export function rowDate(iso: string, today: string): string {
  const day = isoToBRDate(iso)
  const n = diffDays(day, today)
  if (n <= 0) return clock(iso)
  if (n === 1) return 'Ontem'
  if (n < 7) return upper(new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: TZ }))
  return day.split('-').reverse().join('/')
}

// Data no alto da nota: "22 de dezembro de 2026 às 14:32"
export function longDate(iso: string): string {
  return `${new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })} às ${clock(iso)}`
}

export function sortNotes(notes: NoteSummary[], sort: NoteSort): NoteSummary[] {
  const pinned = (n: NoteSummary) => (n.pinned && !n.deleted_at ? 0 : 1)
  return [...notes].sort((a, b) => pinned(a) - pinned(b) || (sort === 'title' ? a.title.localeCompare(b.title, 'pt-BR', { numeric: true, sensitivity: 'base' }) : noteDate(b, sort).localeCompare(noteDate(a, sort))) || a.id.localeCompare(b.id))
}

// Recebe na ordem da tela (fixadas primeiro). Por título não há grupos de data: só Fixadas e Notas.
export function groupNotes(notes: NoteSummary[], today: string, sort: NoteSort = 'edited'): NoteGroup[] {
  const out: NoteGroup[] = []
  for (const n of notes) {
    const label = n.pinned && !n.deleted_at ? 'Fixadas' : sort === 'title' ? 'Notas' : labelOf(isoToBRDate(noteDate(n, sort)), today)
    const last = out[out.length - 1]
    if (last?.label === label) last.notes.push(n)
    else out.push({ label, notes: [n] })
  }
  return out
}

// Sem acento e em minúsculas, com o mesmo comprimento: as posições achadas servem no texto original.
export const plain = (s: string) =>
  s.replace(/./gsu, (c) => {
    const p = c.normalize('NFD')[0].toLowerCase()
    return p.length === c.length ? p : c
  })

// Etiquetas escritas no texto: #casa, #contas-fixas (uma palavra, com hífen ou sublinhado).
const TAG = /(?<![\p{L}\p{N}_#&/])#(\p{L}[\p{L}\p{N}_-]*)/gu
export const sameTag = (a: string, b: string) => a.toLocaleLowerCase('pt-BR') === b.toLocaleLowerCase('pt-BR')

export const tagSpans = (text: string): [number, number][] => Array.from(text.matchAll(TAG), (m) => [m.index, m.index + m[0].length])

export function noteTags(body: string): string[] {
  const out: string[] = []
  for (const [a, b] of tagSpans(body)) {
    const tag = body.slice(a + 1, b)
    if (!out.some((t) => sameTag(t, tag))) out.push(tag)
  }
  return out
}
