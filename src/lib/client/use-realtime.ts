'use client'

// Mantém o snapshot em dia. Dois canais de aviso (o aviso só leva o número `rev`, nunca dado financeiro):
//  - snapshot.realtime preenchido: Supabase Realtime (broadcast, evento `rev`, payload { rev });
//  - senão: EventSource em /api/events (evento `rev`, dado {"rev": number}).
// Rede de segurança: GET /api/rev ao voltar o foco, ao voltar a internet e a cada 30 s.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import useSWR, { mutate } from 'swr'
import { api } from './api'
import { SNAPSHOT_KEY } from './use-snapshot'
import type { Snapshot } from '@/types/finance'

export type SyncState = 'online' | 'syncing' | 'offline'

let state: SyncState = 'online'
const listeners = new Set<() => void>()

function setState(next: SyncState) {
  if (state === next) return
  state = next
  for (const l of Array.from(listeners)) l()
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

// Estado para mostrar na tela ("Atualizado agora", "Atualizando", "Sem internet").
export function useSyncState(): SyncState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => 'online' as SyncState,
  )
}

// App aberto há dias continua na versão antiga. Saiu versão nova: recarrega, mas nunca no meio de um
// preenchimento, e só uma vez por versão (se o servidor oscilar entre duas, não vira ciclo).
const RELOADED_KEY = 'poupi-versao'
function reloadIfNewBuild(remote: string | undefined) {
  const mine = process.env.NEXT_PUBLIC_BUILD
  if (!mine || !remote || remote === mine) return
  const el = document.activeElement
  const typing = (el instanceof HTMLElement && el.isContentEditable) || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  if (typing || document.querySelector('[role="dialog"]')) return
  try {
    if (sessionStorage.getItem(RELOADED_KEY) === remote) return
    sessionStorage.setItem(RELOADED_KEY, remote)
  } catch {
    return
  }
  window.location.reload()
}

const POLL_MS = 30_000
const BACKOFF_START_MS = 1000
const BACKOFF_MAX_MS = 30_000

// Uma nota mudou em algum aparelho: a tela de notas ouve este evento da janela.
export const NOTE_EVENT = 'poupi:nota'
export interface NoteEventDetail {
  id: string
  by: string | null
}
function announceNote(raw: unknown) {
  if (!raw || typeof raw !== 'object') return
  const { id, by } = raw as { id?: unknown; by?: unknown }
  if (typeof id !== 'string') return
  window.dispatchEvent(new CustomEvent<NoteEventDetail>(NOTE_EVENT, { detail: { id, by: typeof by === 'string' ? by : null } }))
}

interface BroadcastPayload {
  payload?: { rev?: unknown }
}

// Montar UMA vez, na casca do app.
export function useRealtime(): SyncState {
  const { data } = useSWR<Snapshot>(SNAPSHOT_KEY, api.snapshot.get, { keepPreviousData: true })
  const revRef = useRef(0)
  revRef.current = data?.rev ?? 0
  const realtime = data?.realtime ?? null
  const rtUrl = realtime?.url
  const rtKey = realtime?.key
  const rtChannel = realtime?.channel
  const hasSnapshot = !!data

  // revalida quando o rev que chegou é maior que o do snapshot em memória
  const refreshIfNewer = useRef<(remote: number) => void>(() => undefined)
  refreshIfNewer.current = (remote: number) => {
    if (typeof remote !== 'number' || !Number.isFinite(remote) || remote <= revRef.current) return
    setState('syncing')
    // a resposta pode ter saído do servidor antes da mudança avisada: confere e busca de novo
    const load = async (tries: number): Promise<void> => {
      const snap = await mutate<Snapshot>(SNAPSHOT_KEY)
      if ((snap?.rev ?? revRef.current) >= remote || tries <= 1) return
      await new Promise((r) => setTimeout(r, 400))
      if (revRef.current < remote) await load(tries - 1)
    }
    load(4).then(
      () => setState(navigator.onLine ? 'online' : 'offline'),
      () => setState('offline'),
    )
  }

  // rede de segurança
  useEffect(() => {
    if (!hasSnapshot) return
    let stopped = false

    async function poll() {
      if (stopped) return
      if (!navigator.onLine) {
        setState('offline')
        return
      }
      try {
        const { rev, build } = await api.rev.get()
        if (stopped) return
        reloadIfNewBuild(build)
        setState('online')
        refreshIfNewer.current(rev)
      } catch {
        if (!stopped) setState(navigator.onLine ? 'syncing' : 'offline')
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll()
    }
    const onOnline = () => void poll()
    const onOffline = () => setState('offline')

    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void poll()
    }, POLL_MS)
    if (!navigator.onLine) setState('offline')

    return () => {
      stopped = true
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.clearInterval(timer)
    }
  }, [hasSnapshot])

  // canal de aviso
  useEffect(() => {
    if (!hasSnapshot) return
    let cancelled = false
    let cleanup: (() => void) | null = null

    if (rtUrl && rtKey && rtChannel) {
      // Supabase Realtime (produção). Import dinâmico: não pesa na primeira carga.
      void import('@supabase/supabase-js').then(({ createClient }) => {
        if (cancelled) return
        const client = createClient(rtUrl, rtKey, { auth: { persistSession: false, autoRefreshToken: false } })
        const channel = client
          .channel(rtChannel)
          .on('broadcast', { event: 'rev' }, (msg: BroadcastPayload) => {
            const rev = msg.payload?.rev
            if (typeof rev === 'number') refreshIfNewer.current(rev)
          })
          .on('broadcast', { event: 'note' }, (msg: { payload?: unknown }) => announceNote(msg.payload))
          .subscribe((status) => {
            // O que mudou antes de o canal ficar pronto (abertura da tela, celular que voltou do bloqueio,
            // reconexão) não tem aviso: confere o rev na hora em que conecta.
            if (status !== 'SUBSCRIBED' || cancelled) return
            api.rev.get().then(
              ({ rev }) => refreshIfNewer.current(rev),
              () => undefined, // sem resposta: a conferência de 30 s cobre
            )
          })
        cleanup = () => {
          void client.removeChannel(channel)
        }
      })
    } else {
      // SSE local, com reconexão de espera crescente
      let source: EventSource | null = null
      let timer: number | null = null
      let wait = BACKOFF_START_MS

      const connect = () => {
        if (cancelled) return
        source = new EventSource('/api/events')
        source.addEventListener('open', () => {
          wait = BACKOFF_START_MS
        })
        source.addEventListener('rev', (ev) => {
          try {
            const parsed: unknown = JSON.parse((ev as MessageEvent<string>).data)
            const rev = parsed && typeof parsed === 'object' && 'rev' in parsed ? (parsed as { rev: unknown }).rev : null
            if (typeof rev === 'number') refreshIfNewer.current(rev)
          } catch {
            // aviso malformado: a rede de segurança cobre
          }
        })
        source.addEventListener('note', (ev) => {
          try {
            announceNote(JSON.parse((ev as MessageEvent<string>).data))
          } catch {
            // aviso malformado: a conferência da própria nota cobre
          }
        })
        source.addEventListener('error', () => {
          source?.close()
          source = null
          if (cancelled) return
          timer = window.setTimeout(connect, wait)
          wait = Math.min(wait * 2, BACKOFF_MAX_MS)
        })
      }
      connect()
      cleanup = () => {
        if (timer !== null) window.clearTimeout(timer)
        source?.close()
      }
    }

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [hasSnapshot, rtUrl, rtKey, rtChannel])

  return useSyncState()
}
