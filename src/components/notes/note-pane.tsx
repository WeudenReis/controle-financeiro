'use client'

// A nota aberta: tela cheia no celular, painel da direita no computador.
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CaretLeft, WifiSlash } from '@phosphor-icons/react'
import type { NoteSummary } from '@/types/finance'
import { Menu, type MenuEntry } from '@/components/board/menu'
import { useMedia } from '@/components/recurring/use-media'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NOTE_EVENT, type NoteEventDetail } from '@/lib/client/use-realtime'
import { deviceId } from '@/lib/client/device'
import { NoteSession } from '@/lib/client/note-sync'
import { cn } from '@/lib/utils'
import { takeHeldText } from './hold-keyboard'
import { useVisibleArea } from './use-keyboard'

const Loading = () => (
  <div className="flex flex-1 flex-col gap-3 p-4 lg:p-8" aria-busy="true" aria-label="Abrindo a nota">
    <Skeleton className="h-9 w-2/3" />
    <Skeleton className="h-5" />
    <Skeleton className="h-5 w-4/5" />
  </div>
)

// o editor só é baixado por quem abre uma nota
const NoteEditor = dynamic(() => import('./note-editor').then((m) => m.NoteEditor), { ssr: false, loading: Loading })

const POLL_LIVE_MS = 5000 // o aviso pode cair sem o navegador perceber
const POLL_ALONE_MS = 3000
// nota parada: confere bem mais espaçado
const QUIET_AFTER_MS = 60_000
const POLL_QUIET_MS = 30_000

interface NotePaneProps {
  id: string
  // pasta da nota nova; undefined = nota que já existe
  create?: { folder_id: string | null }
  summary: NoteSummary | undefined
  // true = chega aviso na hora; sem isso, confere mais vezes
  live: boolean
  menu: MenuEntry[]
  onBack: () => void
  onSaved: () => void
  onRestore: () => void
}

export function NotePane({ id, create, summary, live, menu, onBack, onSaved, onRestore }: NotePaneProps) {
  const [session, setSession] = useState<NoteSession | null>(null)
  // o que valia ao abrir: depois da primeira gravação a nota deixa de ser nova, mas a sessão é a mesma
  const start = useRef({ create, onSaved })
  start.current.onSaved = onSaved

  useEffect(() => {
    const s = new NoteSession(id, start.current.create, () => start.current.onSaved())
    setSession(s)
    void s.start()
    const pull = () => {
      if (document.visibilityState === 'visible') void s.sync()
    }
    const notice = (e: Event) => {
      const d = (e as CustomEvent<NoteEventDetail>).detail
      if (d.id === id && d.by !== deviceId()) pull()
    }
    window.addEventListener(NOTE_EVENT, notice)
    window.addEventListener('online', pull)
    return () => {
      window.removeEventListener(NOTE_EVENT, notice)
      window.removeEventListener('online', pull)
      takeHeldText() // saiu antes de o editor abrir: não deixa o campo invisível para trás
      void s.close()
    }
  }, [id])

  useEffect(() => {
    if (!session) return
    let last = 0
    const timer = window.setInterval(
      () => {
        const now = Date.now()
        if (document.visibilityState !== 'visible' || (now - session.changedAt > QUIET_AFTER_MS && now - last < POLL_QUIET_MS)) return
        last = now
        void session.sync()
      },
      live ? POLL_LIVE_MS : POLL_ALONE_MS,
    )
    return () => window.clearInterval(timer)
  }, [session, live])

  return session && session.id === id ? (
    <Open key={id} session={session} fresh={!!start.current.create} trashed={!!summary?.deleted_at} menu={menu} onBack={onBack} onRestore={onRestore} />
  ) : (
    <Frame onBack={onBack}>
      <Loading />
    </Frame>
  )
}

function Frame({ children, onBack, end, tools, keyboard }: { children: React.ReactNode; onBack: () => void; end?: React.ReactNode; tools?: boolean; keyboard?: { height: number; top: number } | null }) {
  return (
    <section
      data-tela="nota"
      aria-label="Nota"
      style={keyboard ? { height: keyboard.height, transform: `translateY(${keyboard.top}px)` } : undefined}
      className="flex flex-col bg-p-surface max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:z-40 max-lg:h-dvh lg:relative lg:h-full lg:min-w-0 lg:flex-1"
    >
      {/* no computador largo, as opções ficam na mesma linha dos formatos */}
      <header className={cn('shrink-0 border-b border-p-line pt-safe lg:border-0 lg:pt-0', tools && 'xl:absolute xl:right-0 xl:top-0.5 xl:z-10')}>
        <div className="flex h-14 items-center justify-between gap-2 px-2 lg:h-12 lg:px-4">
          <button type="button" onClick={onBack} className="inline-flex h-11 items-center gap-1 rounded-ctl pl-1 pr-3 text-lg font-medium lg:hidden">
            <CaretLeft size={22} weight="bold" aria-hidden />
            Notas
          </button>
          <div className="ml-auto flex items-center gap-1">{end}</div>
        </div>
      </header>
      {children}
    </section>
  )
}

function Open({ session, fresh, trashed, menu, onBack, onRestore }: { session: NoteSession; fresh: boolean; trashed: boolean; menu: MenuEntry[]; onBack: () => void; onRestore: () => void }) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  const small = !useMedia('(min-width: 1024px)')
  const area = useVisibleArea(small)
  const [writing, setWriting] = useState(false)

  // atrás da nota em tela cheia, a lista não rola
  useEffect(() => {
    if (!small) return
    const root = document.documentElement
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = ''
    }
  }, [small])

  const waiting = state === 'loading' || (state === 'offline' && session.isEmpty())
  return (
    <Frame
      onBack={onBack}
      tools={!trashed && !waiting && state !== 'gone'}
      keyboard={area?.keyboard ? area : null}
      end={
        <>
          <span role="status" className={cn('flex items-center gap-1.5 text-sm', state === 'refused' ? 'text-p-out' : 'text-p-ink-2')}>
            {state === 'offline' && (
              <>
                <WifiSlash size={16} weight="fill" aria-hidden />
                Sem internet, guardado aqui
              </>
            )}
            {state === 'refused' && session.problem}
          </span>
          {trashed && state !== 'gone' && <Button onClick={onRestore}>Recuperar</Button>}
          {state !== 'gone' && menu.length > 0 && <Menu label="Opções da nota" items={menu} />}
          {writing && small && (
            <Button variant="ghost" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>
              Pronto
            </Button>
          )}
        </>
      }
    >
      {state === 'gone' ? (
        <EmptyState icon="Trash" title="Esta nota foi apagada">
          <Button variant="secondary" onClick={onBack}>
            Ver as notas
          </Button>
        </EmptyState>
      ) : waiting ? (
        <Loading />
      ) : (
        <NoteEditor session={session} editable={!trashed} fresh={fresh} keyboard={!!area?.keyboard} onFocusChange={setWriting} />
      )}
    </Frame>
  )
}
