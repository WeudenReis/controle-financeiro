'use client'

// A nota aberta: tela cheia no celular, painel da direita no computador.
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CaretLeft, WifiSlash } from '@phosphor-icons/react'
import type { NoteSummary } from '@/types/finance'
import type { MenuEntry } from '@/components/board/menu'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NOTE_EVENT, type NoteEventDetail } from '@/lib/client/use-realtime'
import { deviceId } from '@/lib/client/device'
import { NoteSession } from '@/lib/client/note-sync'
import { noteText } from '@/lib/domain/note-text'
import { cn } from '@/lib/utils'
import { takeHeldText } from './hold-keyboard'
import { useVisibleArea } from './use-keyboard'

const Loading = () => (
  <div className="mx-auto flex w-full max-w-[884px] flex-1 flex-col gap-3 p-5 pt-10 lg:px-8" aria-busy="true" aria-label="Abrindo a nota">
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

const TEXT_MS = 120 // título e prévia da lista acompanham a digitação, sem recalcular a cada tecla

export interface LiveText {
  id: string
  title: string
  preview: string
  // alguém escreveu nesta visita (a nota sobe na lista na hora)
  at: string | null
}

interface NotePaneProps {
  id: string
  // pasta da nota nova; undefined = nota que já existe
  create?: { folder_id: string | null }
  summary: NoteSummary | undefined
  // true = chega aviso na hora; sem isso, confere mais vezes
  live: boolean
  small: boolean
  focus: boolean
  query: string
  menu: MenuEntry[]
  // lugar da barra de formatos na barra de cima do computador
  slots: { tools: HTMLElement | null; more: HTMLElement | null }
  // a sessão da nota aberta, para quem precisa do texto que está na tela
  sessionRef: React.RefObject<NoteSession | null>
  onBack: () => void
  onSaved: () => void
  onText: (t: LiveText) => void
  onRestore: () => void
}

export function NotePane({ id, create, live, sessionRef, onSaved, onText, ...rest }: NotePaneProps) {
  const [session, setSession] = useState<NoteSession | null>(null)
  // o que valia ao abrir: depois da primeira gravação a nota deixa de ser nova, mas a sessão é a mesma
  const start = useRef({ create, onSaved, onText })
  start.current.onSaved = onSaved
  start.current.onText = onText

  useEffect(() => {
    const s = new NoteSession(id, start.current.create, () => start.current.onSaved())
    setSession(s)
    sessionRef.current = s
    void s.start()
    const pull = () => {
      if (document.visibilityState === 'visible') void s.sync()
    }
    const notice = (e: Event) => {
      const d = (e as CustomEvent<NoteEventDetail>).detail
      if (d.id === id && d.by !== deviceId()) pull()
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    let at: string | null = null
    const read = () => {
      timer = null
      const { title, preview } = noteText(s.doc)
      start.current.onText({ id, title, preview, at })
    }
    const wrote = (_: Uint8Array, origin: unknown) => {
      if (origin !== 'server') at = new Date().toISOString()
      timer ??= setTimeout(read, TEXT_MS)
    }
    s.doc.on('update', wrote)
    window.addEventListener(NOTE_EVENT, notice)
    window.addEventListener('online', pull)
    return () => {
      if (timer) clearTimeout(timer)
      s.doc.off('update', wrote)
      window.removeEventListener(NOTE_EVENT, notice)
      window.removeEventListener('online', pull)
      if (sessionRef.current === s) sessionRef.current = null
      takeHeldText() // saiu antes de o editor abrir: não deixa o campo invisível para trás
      void s.close()
    }
  }, [id, sessionRef])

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
    <Open key={id} session={session} fresh={!!start.current.create} {...rest} />
  ) : (
    <Frame small={rest.small} onBack={rest.onBack}>
      <Loading />
    </Frame>
  )
}

interface FrameProps {
  small: boolean
  children: React.ReactNode
  onBack: () => void
  // botões da direita, no celular (no computador eles ficam na barra de cima da tela)
  end?: React.ReactNode
  keyboard?: { height: number; top: number } | null
}

function Frame({ small, children, onBack, end, keyboard }: FrameProps) {
  return (
    <section
      data-tela="nota"
      aria-label="Nota"
      style={keyboard ? { height: keyboard.height, transform: `translateY(${keyboard.top}px)` } : undefined}
      className="notas-tema flex flex-col bg-p-surface max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:z-40 max-lg:h-dvh lg:min-h-0 lg:min-w-0 lg:flex-1"
    >
      {small && (
        <header className="shrink-0 pt-safe">
          <div className="flex h-14 items-center justify-between gap-2 px-2">
            <button type="button" onClick={onBack} className="inline-flex h-11 items-center gap-1 rounded-ctl pl-1 pr-3 text-lg text-n-link">
              <CaretLeft size={22} weight="bold" aria-hidden />
              Notas
            </button>
            <div className="ml-auto flex items-center gap-1">{end}</div>
          </div>
        </header>
      )}
      {children}
    </section>
  )
}

type OpenProps = Omit<NotePaneProps, 'id' | 'create' | 'live' | 'sessionRef' | 'onSaved' | 'onText'> & { session: NoteSession; fresh: boolean }

function Open({ session, fresh, summary, small, focus, query, menu, slots, onBack, onRestore }: OpenProps) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  const area = useVisibleArea(small)
  const [writing, setWriting] = useState(false)
  // no celular os botões ficam no cabeçalho da própria nota
  const [end, setEnd] = useState<HTMLElement | null>(null)
  const [born] = useState(() => new Date().toISOString())
  const trashed = !!summary?.deleted_at

  // atrás da nota em tela cheia, a lista não rola
  useEffect(() => {
    if (!small) return
    const root = document.documentElement
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = ''
    }
  }, [small])

  const waiting = state === 'loading' || (state === 'offline' && session.isEmpty() && !fresh)
  return (
    <Frame
      small={small}
      onBack={onBack}
      keyboard={area?.keyboard ? area : null}
      end={
        <>
          <span ref={setEnd} />
          {writing && (
            <button type="button" onClick={() => (document.activeElement as HTMLElement | null)?.blur()} className="h-11 rounded-ctl px-3 text-lg font-semibold text-n-link">
              Pronto
            </button>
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
        <NoteEditor
          session={session}
          editable={!trashed}
          fresh={fresh}
          small={small}
          keyboard={!!area?.keyboard}
          focus={focus}
          query={query}
          title={summary?.title || 'Nova Nota'}
          dates={summary ? { edited: summary.edited_at, created: summary.created_at } : fresh ? { edited: born, created: born } : null}
          slots={small ? { tools: null, more: end } : slots}
          menu={menu}
          onFocusChange={setWriting}
          status={
            <span role="status" className={cn('contents', state === 'refused' && 'text-p-out')}>
              {state === 'offline' && (
                <span className="flex items-center gap-1.5">
                  <WifiSlash size={14} weight="fill" aria-hidden />
                  Sem internet, guardado aqui
                </span>
              )}
              {state === 'refused' && <span>{session.problem}</span>}
              {trashed && (
                <Button size="sm" onClick={onRestore}>
                  Recuperar
                </Button>
              )}
            </span>
          }
        />
      )}
    </Frame>
  )
}
