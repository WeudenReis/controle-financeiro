// Aviso de tempo real: "mudou, rev N". O aviso NUNCA leva dado financeiro, só o número.
// - Local: emissor em memória, que alimenta o SSE de GET /api/events.
// - Produção: além do emissor, publica no Supabase Realtime (Broadcast) pela API REST; o
//   navegador assina o canal com a chave pública. O nome do canal é secreto: deriva do
//   SESSION_SECRET (HMAC) e só chega ao navegador dentro do snapshot (que exige sessão).
import { createHmac } from 'node:crypto'
import type { RealtimeConfig } from '@/types/finance'

type Listener = (rev: number) => void
// Nota que mudou: só o código dela, a versão e o aparelho. O texto nunca vai no aviso.
export interface NoteNotice {
  id: string
  version: number
  by: string | null
}
type NoteListener = (n: NoteNotice) => void

interface Holder {
  poupiRealtimeListeners?: Set<Listener>
  poupiNoteListeners?: Set<NoteListener>
}
// `next dev` recarrega os módulos: o emissor fica em globalThis para sobreviver
const g = globalThis as unknown as Holder

function listeners(): Set<Listener> {
  if (!g.poupiRealtimeListeners) g.poupiRealtimeListeners = new Set()
  return g.poupiRealtimeListeners
}

// Recebe todo aviso de mudança. Devolve a função que cancela a assinatura.
export function subscribe(fn: Listener): () => void {
  const set = listeners()
  set.add(fn)
  return () => {
    set.delete(fn)
  }
}

function noteListeners(): Set<NoteListener> {
  if (!g.poupiNoteListeners) g.poupiNoteListeners = new Set()
  return g.poupiNoteListeners
}

export function subscribeNotes(fn: NoteListener): () => void {
  const set = noteListeners()
  set.add(fn)
  return () => {
    set.delete(fn)
  }
}

const BROADCAST_TIMEOUT_MS = 2000

function env(name: string): string {
  return (process.env[name] || '').trim()
}

function channelName(): string | null {
  const secret = env('SESSION_SECRET')
  if (!secret) return null
  return 'poupi-' + createHmac('sha256', secret).update('realtime-channel').digest('hex').slice(0, 40)
}

// null = o navegador usa o canal local (SSE)
export function getRealtimeConfig(): RealtimeConfig | null {
  const url = env('SUPABASE_URL').replace(/\/+$/, '')
  const key = env('SUPABASE_ANON_KEY')
  const channel = channelName()
  if (!url || !key || !channel) return null
  return { url, key, channel }
}

async function publishToSupabase(event: 'rev' | 'note', payload: object): Promise<void> {
  const url = env('SUPABASE_URL').replace(/\/+$/, '')
  // a chave pública basta para avisar num canal público: a chave mestra do Supabase não entra no app
  const key = env('SUPABASE_ANON_KEY')
  const channel = channelName()
  if (!url || !key || !channel) return
  const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ topic: channel, event, payload }] }),
    signal: AbortSignal.timeout(BROADCAST_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

// Avisa quem está ouvindo. Nunca lança: falha no aviso não derruba a gravação.
export async function notifyChange(rev: number): Promise<void> {
  for (const fn of Array.from(listeners())) {
    try {
      fn(rev)
    } catch (err) {
      console.error('Falha ao entregar o aviso local:', err instanceof Error ? err.message : 'desconhecido')
    }
  }
  try {
    await publishToSupabase('rev', { rev })
  } catch (err) {
    // só o texto do erro (a requisição leva a chave do servidor: nada dela vai para o log)
    console.error('Falha ao publicar no Supabase Realtime:', err instanceof Error ? err.message : 'desconhecido')
  }
}

// Avisa que uma nota mudou. Não sobe o `rev`: digitar não pode recarregar o extrato inteiro nos outros aparelhos.
export async function notifyNote(notice: NoteNotice): Promise<void> {
  for (const fn of Array.from(noteListeners())) {
    try {
      fn(notice)
    } catch (err) {
      console.error('Falha ao entregar o aviso da nota:', err instanceof Error ? err.message : 'desconhecido')
    }
  }
  try {
    await publishToSupabase('note', notice)
  } catch (err) {
    console.error('Falha ao publicar a nota no Supabase Realtime:', err instanceof Error ? err.message : 'desconhecido')
  }
}
