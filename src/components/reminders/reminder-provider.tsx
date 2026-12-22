'use client'

// Lembretes em qualquer tela: abre a folha de criar e editar, mostra o que tocou e toca o despertador.
import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Reminder } from '@/types/finance'
import { toast } from '@/components/ui/toast'
import { startAlarm } from '@/lib/client/alarm-sound'
import { usePush } from '@/lib/client/push'
import { reloadReminders, useNow, useReminderList } from '@/lib/client/use-reminders'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { ALARM_RINGS, isOpen, MIN, shownAt, whenText } from '@/lib/domain/reminders'

const ReminderSheet = dynamic(() => import('./reminder-sheet').then((m) => m.ReminderSheet), { ssr: false })
const RingSheet = dynamic(() => import('./ring-sheet').then((m) => m.RingSheet), { ssr: false })

export interface NewReminder {
  text: string
  noteId: string | null
  // preso à linha do cursor: o texto é o dela
  line?: boolean
  // deixa a nota pronta (marca a linha, grava no servidor); devolve como desfazer
  prepare?: (id: string) => Promise<() => void>
}

interface ReminderApi {
  list: Reminder[] | undefined
  error: Error | undefined
  now: Date
  create: (n: NewReminder) => void
  edit: (r: Reminder) => void
}

const Ctx = createContext<ReminderApi | null>(null)

export function useReminders(): ReminderApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useReminders precisa estar dentro do AppShell')
  return v
}

// /notes?n=...&lembrete=ID: é o endereço da notificação
function FromAddress({ onAsk }: { onAsk: (id: string) => void }) {
  const id = useSearchParams().get('lembrete')
  const path = usePathname()
  useEffect(() => {
    if (!id) return
    const url = new URL(window.location.href)
    url.searchParams.delete('lembrete')
    window.history.replaceState(null, '', `${path}${url.search}`)
    onAsk(id)
  }, [id, path, onAsk])
  return null
}

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { data: list, error } = useReminderList()
  const now = useNow()
  const router = useRouter()
  const rev = useSnapshot().data?.rev
  const push = usePush().state
  const [sheet, setSheet] = useState<{ draft: NewReminder } | { reminder: Reminder } | null>(null)
  const [ringing, setRinging] = useState<string | null>(null)

  // algo mudou neste ou em outro aparelho
  const seenRev = useRef(rev)
  useEffect(() => {
    if (rev === seenRev.current) return
    if (seenRev.current !== undefined) void reloadReminders()
    seenRev.current = rev
  }, [rev])

  const ask = useCallback(async (id: string) => {
    // a lista em memória pode ser de antes de ele tocar
    const r = (await reloadReminders().catch(() => undefined))?.find((x) => x.id === id)
    if (!r) return toast.error('Este lembrete não existe mais.')
    if (!isOpen(r)) return toast.success('Este lembrete já foi concluído.')
    // notificação antiga: concluir aqui pularia o próximo
    if (!r.due_at) return toast.success(`Próximo aviso: ${whenText(shownAt(r))}`)
    setRinging(id)
  }, [])

  // toque na notificação com o app aberto
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const heard = (e: MessageEvent<{ type?: string; url?: string } | null>) => {
      if (e.data?.type !== 'abrir' || !e.data.url) return
      const url = new URL(e.data.url)
      if (url.origin === window.location.origin) router.push(url.pathname + url.search, { scroll: false })
    }
    navigator.serviceWorker.addEventListener('message', heard)
    return () => navigator.serviceWorker.removeEventListener('message', heard)
  }, [router])

  // Tocou com o app aberto. O despertador abre a folha; o resto só avisa, e apenas se a notificação não vai aparecer.
  const heard = useRef<Map<string, string> | null>(null)
  useEffect(() => {
    if (!list) return
    const before = heard.current
    const call = (r: Reminder) => `${r.due_at}|${r.rings}`
    heard.current = new Map(list.map((r) => [r.id, call(r)]))
    const rang = list.filter((r) => isOpen(r) && r.due_at && r.rings > 0 && (before ? before.get(r.id) !== call(r) : r.alarm && Date.now() - Date.parse(r.due_at) < ALARM_RINGS * MIN))
    if (rang.length === 0 || document.visibilityState !== 'visible') return
    const alarm = rang.find((r) => r.alarm)
    if (alarm) setRinging(alarm.id)
    else if (push !== 'on') for (const r of rang) toast.reminder(r.text)
  }, [list, push])

  const due = list?.filter((r) => isOpen(r) && r.due_at).length
  useEffect(() => {
    if (due === undefined || !('setAppBadge' in navigator)) return
    void navigator.setAppBadge(due).catch(() => undefined)
  }, [due])

  const called = ringing ? list?.find((r) => r.id === ringing) : undefined
  // concluído ou adiado em outro aparelho: para de tocar aqui também
  const loud = !!called?.alarm && !!called.due_at && called.rings > 0 && called.rings < ALARM_RINGS
  useEffect(() => {
    if (!loud) return
    const stop = startAlarm()
    // ninguém por perto, ou sem internet para saber que já foi concluído: não toca para sempre
    const timer = window.setTimeout(stop, ALARM_RINGS * MIN)
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [loud])

  const value = useMemo(() => ({ list, error, now, create: (draft: NewReminder) => setSheet({ draft }), edit: (reminder: Reminder) => setSheet({ reminder }) }), [list, error, now])
  return (
    <Ctx.Provider value={value}>
      {children}
      <Suspense>
        <FromAddress onAsk={ask} />
      </Suspense>
      {called && (
        <RingSheet
          reminder={called}
          now={now}
          onEdit={() => {
            setRinging(null)
            setSheet({ reminder: called })
          }}
          onClose={() => setRinging(null)}
        />
      )}
      {sheet && <ReminderSheet {...sheet} onClose={() => setSheet(null)} />}
    </Ctx.Provider>
  )
}
