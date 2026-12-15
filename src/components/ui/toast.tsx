'use client'

import { useSyncExternalStore } from 'react'
import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'

// Avisos. `toast.success('Gasto registrado')` pode ser chamado de qualquer lugar (hooks, ações).
// O <Toaster /> fica no layout raiz e é uma região aria-live.

type Tone = 'success' | 'error'
interface ToastItem {
  id: number
  tone: Tone
  message: string
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function emit() {
  for (const l of Array.from(listeners)) l()
}

function dismiss(id: number) {
  const t = timers.get(id)
  if (t) clearTimeout(t)
  timers.delete(id)
  items = items.filter((i) => i.id !== id)
  emit()
}

function push(tone: Tone, message: string) {
  // mesma mensagem já na tela: não empilha
  if (items.some((i) => i.message === message && i.tone === tone)) return
  const id = nextId++
  items = [...items.slice(-2), { id, tone, message }]
  timers.set(id, setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3500))
  emit()
}

export const toast = {
  success: (message: string) => push('success', message),
  error: (message: string) => push('error', message),
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
const getSnapshot = () => items
const empty: ToastItem[] = []

export function Toaster() {
  const list = useSyncExternalStore(subscribe, getSnapshot, () => empty)
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      role="region"
      aria-label="Avisos"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2 px-4 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:items-end lg:px-0"
    >
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'p-anim-pop pointer-events-auto flex max-w-[420px] items-start gap-3 rounded-ctl px-4 py-3 text-base shadow-float',
            t.tone === 'error' ? 'bg-p-out text-white dark:text-[#14201a]' : 'bg-p-ink text-p-surface',
          )}
        >
          {t.tone === 'error' ? <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden /> : <CheckCircle size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1">{t.message}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Fechar aviso" className="-mr-1 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-ctl hover:opacity-70">
            <X size={16} weight="bold" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
