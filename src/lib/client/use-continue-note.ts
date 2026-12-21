'use client'

// Começou a escrever em um aparelho, abriu o app no outro: a nota abre sozinha, no mesmo lugar.
// Vale só ao abrir o app ou voltar para ele, e uma vez por escrita: quem saiu da nota não é puxado de volta.
import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { mutate } from 'swr'
import { api } from './api'
import { deviceId } from './device'
import { hasPendingNotes, SEEN_KEY, sendPendingNotes } from './note-sync'

// a lista de notas, com qualquer busca
export const isNotesKey = (k: unknown) => Array.isArray(k) && k[0] === 'notes'

const RECENT_MS = 15 * 60_000
const AWAY_MS = 3000
const RETRY_MS = 30_000

export function useContinueNote() {
  const router = useRouter()
  const pathname = usePathname()
  const path = useRef(pathname)
  path.current = pathname

  useEffect(() => {
    let hiddenAt = 0
    async function check(opening: boolean) {
      // aberto num endereço próprio (atalho, link): respeita o que foi pedido
      if (opening && (window.location.search || !['/dashboard', '/notes'].includes(path.current))) return
      try {
        const { note } = await api.rev.get()
        if (!note || !note.by || note.by === deviceId() || Date.now() - Date.parse(note.at) > RECENT_MS) return
        if (note.at <= (localStorage.getItem(SEEN_KEY) ?? '')) return
        if (document.visibilityState !== 'visible' || document.querySelector('[role="dialog"]')) return
        const el = document.activeElement
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return
        localStorage.setItem(SEEN_KEY, note.at)
        if (new URLSearchParams(window.location.search).get('n') !== note.id) router.push(`/notes?n=${note.id}`, { scroll: false })
      } catch {
        // sem internet ou sem armazenamento: o app abre normalmente
      }
    }
    const visible = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      send()
      if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) void check(false)
    }
    // o que ficou por enviar da última vez
    const send = () => {
      if (!navigator.onLine || !hasPendingNotes()) return
      const open = new URLSearchParams(window.location.search).get('n')
      void sendPendingNotes(open).then((sent) => {
        if (sent) void mutate(isNotesKey)
      })
    }
    void check(true)
    send()
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', send)
    const retry = window.setInterval(send, RETRY_MS)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', send)
      window.clearInterval(retry)
    }
  }, [router])
}
