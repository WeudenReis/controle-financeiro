'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import useSWR, { mutate } from 'swr'
import { FolderPlus, MagnifyingGlass, NotePencil, PushPin } from '@phosphor-icons/react'
import type { NoteSummary, NotesList } from '@/types/finance'
import { Menu, type MenuEntry } from '@/components/board/menu'
import { NameSheet } from '@/components/board/name-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { holdKeyboard } from '@/components/notes/hold-keyboard'
import { NotePane } from '@/components/notes/note-pane'
import { useMedia } from '@/components/recurring/use-media'
import { Button, IconButton } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { shortDate } from '@/lib/client/format'
import { clockTime } from '@/lib/client/relative-time'
import { isNotesKey } from '@/lib/client/use-continue-note'
import { NOTE_EVENT } from '@/lib/client/use-realtime'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { isoToBRDate, todayBR } from '@/lib/domain/dates'
import { groupNotes } from '@/lib/domain/notes'
import { cn } from '@/lib/utils'

const PAGE = 10
const REFRESH_WAIT_MS = 700
const TRASH = 'apagadas'

const reload = () => mutate(isNotesKey)
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.')
const nameOf = (n: Pick<NoteSummary, 'title'>) => n.title || 'Sem título'

export function NotesView() {
  const wide = useMedia('(min-width: 1024px)')
  const live = !!useSnapshot().data?.realtime
  const params = useSearchParams()
  const openId = params.get('n')
  const today = todayBR()

  // 'todas', 'apagadas' ou o id da pasta
  const [place, setPlace] = useState('todas')
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const [dropping, setDropping] = useState(false)
  const [destroying, setDestroying] = useState<NoteSummary | null>(null)
  // notas criadas aqui que ainda não existem no servidor
  const fresh = useRef(new Map<string, { folder_id: string | null }>())
  const pushed = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [query])

  const { data, error } = useSWR<NotesList, Error>(['notes', q], () => api.notes.list(q), { keepPreviousData: true, refreshInterval: live ? 0 : 10_000 })

  // aviso de outro aparelho: atualiza títulos e ordem, sem uma busca por letra digitada
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshSoon = useRef(() => {
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      void reload()
    }, REFRESH_WAIT_MS)
  }).current
  useEffect(() => {
    window.addEventListener(NOTE_EVENT, refreshSoon)
    return () => {
      window.removeEventListener(NOTE_EVENT, refreshSoon)
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
    }
  }, [refreshSoon])

  const all = useMemo(() => data?.notes ?? [], [data])
  const folders = useMemo(() => data?.folders ?? [], [data])
  const folder = folders.find((f) => f.id === place)
  const trashCount = all.filter((n) => n.deleted_at).length
  // pasta apagada em outro aparelho ou lixeira que esvaziou: volta para todas
  const where = place === TRASH ? (trashCount > 0 || q ? TRASH : 'todas') : folder ? place : 'todas'
  const shown = useMemo(() => all.filter((n) => (where === TRASH ? n.deleted_at : !n.deleted_at && (where === 'todas' || n.folder_id === where))), [all, where])
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const current = Math.min(page, pages)
  const groups = groupNotes(shown.slice((current - 1) * PAGE, current * PAGE), today)

  // endereço muda sem ir ao servidor: a nota abre na hora, e o voltar do celular funciona
  function open(id: string) {
    if (id === openId) return
    window.history.pushState(null, '', `/notes?n=${id}`)
    pushed.current++
  }
  function back() {
    if (pushed.current > 0 && !wide) {
      pushed.current--
      window.history.back()
    } else window.history.replaceState(null, '', '/notes')
  }

  function create() {
    const id = crypto.randomUUID()
    fresh.current.set(id, { folder_id: folder?.id ?? null })
    if (where === TRASH) setPlace('todas')
    if (!wide) holdKeyboard()
    open(id)
  }

  // /notes?nova=1 (atalho do app e "+"): já abre escrevendo
  const asked = params.get('nova') === '1'
  const createRef = useRef(create)
  createRef.current = create
  useEffect(() => {
    if (!asked) return
    window.history.replaceState(null, '', '/notes')
    createRef.current()
  }, [asked])

  // no computador a nota mais recente já aparece aberta
  const first = shown[0]?.id
  useEffect(() => {
    if (wide && !openId && !asked && first && !q) window.history.replaceState(null, '', `/notes?n=${first}`)
  }, [wide, openId, asked, first, q])

  async function change(id: string, p: Parameters<typeof api.notes.update>[1], done?: string) {
    try {
      await api.notes.update(id, p)
      await reload()
      if (done) toast.success(done)
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }

  async function trash(n: NoteSummary) {
    if (!(await change(n.id, { deleted: true }, 'Nota apagada'))) return
    if (n.id === openId) back()
  }

  function menuOf(n: NoteSummary): MenuEntry[] {
    if (n.deleted_at)
      return [
        { kind: 'item', key: 'volta', label: 'Recuperar', onSelect: () => void change(n.id, { deleted: false }, 'Nota recuperada') },
        { kind: 'item', key: 'fim', label: 'Apagar de vez', danger: true, onSelect: () => setDestroying(n) },
      ]
    return [
      { kind: 'item', key: 'fixa', label: n.pinned ? 'Desafixar' : 'Fixar no topo', onSelect: () => void change(n.id, { pinned: !n.pinned }) },
      ...(folders.length > 0
        ? [
            { kind: 'heading' as const, key: 'h', label: 'Mover para' },
            ...folders.map((f) => ({ kind: 'item' as const, key: f.id, label: f.name, current: n.folder_id === f.id, disabled: n.folder_id === f.id, onSelect: () => void change(n.id, { folder_id: f.id }) })),
            ...(n.folder_id ? [{ kind: 'item' as const, key: 'sem', label: 'Tirar da pasta', onSelect: () => void change(n.id, { folder_id: null }) }] : []),
          ]
        : []),
      { kind: 'item', key: 'apaga', label: 'Apagar', danger: true, onSelect: () => void trash(n) },
    ]
  }

  const openNote = all.find((n) => n.id === openId)
  const chips = [{ id: 'todas', name: 'Todas' }, ...folders, ...(trashCount > 0 ? [{ id: TRASH, name: 'Apagadas' }] : [])]

  const list = (
    <div className="flex min-w-0 flex-col gap-3 lg:h-full lg:w-[340px] lg:shrink-0 lg:gap-2 lg:border-r lg:border-p-line lg:p-3">
      <div className="relative">
        <MagnifyingGlass size={20} weight="fill" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
        <Input type="search" aria-label="Buscar nas notas" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
      </div>
      <div className="flex items-center gap-1">
        <div role="radiogroup" aria-label="Pasta" className="scrollbar-none -ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 lg:-ml-3 lg:px-3">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={c.id === where}
              onClick={() => {
                setPlace(c.id)
                setPage(1)
              }}
              className={cn(
                'h-11 max-w-[200px] shrink-0 truncate rounded-pill border px-4 text-base font-medium transition-colors lg:h-9 lg:px-3',
                c.id === where ? 'border-p-brand bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
        {folder && (
          <Menu
            label={`Opções da pasta ${folder.name}`}
            items={[
              { kind: 'item', key: 'nome', label: 'Renomear pasta', onSelect: () => setNaming('rename') },
              { kind: 'item', key: 'apaga', label: 'Apagar pasta', danger: true, onSelect: () => setDropping(true) },
            ]}
          />
        )}
        <IconButton aria-label="Nova pasta" onClick={() => setNaming('new')}>
          <FolderPlus size={22} weight="fill" aria-hidden />
        </IconButton>
      </div>

      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {!data && !error ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : !data ? (
          <EmptyState icon="Warning" title="Não foi possível carregar as notas" text={error?.message}>
            <Button onClick={() => void reload()}>Tentar de novo</Button>
          </EmptyState>
        ) : shown.length === 0 ? (
          q ? (
            <EmptyState icon="Note" title="Nada encontrado" />
          ) : (
            <EmptyState icon="Note" title={folder ? 'Pasta vazia' : 'Nenhuma nota ainda'}>
              <Button onClick={create}>Escrever a primeira</Button>
            </EmptyState>
          )
        ) : (
          groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="px-1 pb-1.5 text-base font-semibold lg:px-2">{g.label}</h2>
              <ul className="p-card p-divide overflow-hidden lg:rounded-none lg:border-0">
                {g.notes.map((n) => {
                  const on = n.id === openId && wide
                  const day = isoToBRDate(n.edited_at)
                  return (
                    <li key={n.id} className={cn('flex items-center lg:rounded-ctl lg:!border-0', on && 'bg-p-surface-2')}>
                      <button type="button" onClick={() => open(n.id)} aria-current={on || undefined} className="min-w-0 flex-1 px-4 py-2.5 text-left lg:px-3">
                        <span className="flex items-center gap-1.5">
                          {n.pinned && !n.deleted_at && <PushPin size={14} weight="fill" aria-label="Fixada" className="shrink-0" />}
                          <span className="truncate text-base font-semibold">{nameOf(n)}</span>
                        </span>
                        <span className="block truncate text-sm text-p-ink-2">
                          {day === today ? clockTime(n.edited_at) : shortDate(day)}
                          {n.preview && <span className="ml-2">{n.preview}</span>}
                        </span>
                      </button>
                      <Menu label={`Opções de ${nameOf(n)}`} items={menuOf(n)} className="mr-1" />
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
        {where === TRASH && shown.length > 0 && <p className="px-1 text-sm text-p-ink-2">Somem de vez depois de 30 dias.</p>}
        <Pagination page={current} pageSize={PAGE} total={shown.length} onChange={setPage} label="notas" />
      </div>
    </div>
  )

  return (
    <PageShell
      title="Notas"
      actionOnMobile="barra"
      action={
        <Button onClick={create}>
          <NotePencil size={18} weight="fill" aria-hidden />
          Nova nota
        </Button>
      }
    >
      <div className="lg:flex lg:h-[calc(100dvh-148px)] lg:min-h-[420px] lg:overflow-hidden lg:rounded-card lg:border lg:border-p-line lg:bg-p-surface">
        {list}
        {openId ? (
          <NotePane
            key={openId}
            id={openId}
            create={fresh.current.get(openId)}
            summary={openNote}
            live={live}
            menu={openNote ? menuOf(openNote) : []}
            onBack={back}
            onSaved={() => {
              fresh.current.delete(openId)
              refreshSoon()
            }}
            onRestore={() => void change(openId, { deleted: false }, 'Nota recuperada')}
          />
        ) : (
          <div className="hidden flex-1 items-center justify-center lg:flex" />
        )}
      </div>

      <NameSheet
        open={naming !== null}
        title={naming === 'rename' ? 'Renomear pasta' : 'Nova pasta'}
        label="Nome"
        initial={naming === 'rename' ? folder?.name : ''}
        confirmLabel={naming === 'rename' ? 'Salvar' : 'Criar pasta'}
        onClose={() => setNaming(null)}
        onSubmit={async (name) => {
          try {
            if (naming === 'rename' && folder) await api.notes.renameFolder(folder.id, name)
            else {
              const f = await api.notes.createFolder(name)
              await mutate(isNotesKey)
              setPlace(f.id)
              setPage(1)
            }
            setNaming(null)
            void reload()
          } catch (e) {
            fail(e)
          }
        }}
      />
      <ConfirmDialog
        open={dropping && !!folder}
        title={`Apagar a pasta ${folder?.name ?? ''}?`}
        message="As notas dela continuam em Todas."
        confirmLabel="Apagar pasta"
        onClose={() => setDropping(false)}
        onConfirm={async () => {
          if (!folder) return
          try {
            await api.notes.removeFolder(folder.id)
            setPlace('todas')
            void reload()
          } catch (e) {
            fail(e)
          }
          setDropping(false)
        }}
      />
      <ConfirmDialog
        open={!!destroying}
        title={`Apagar de vez "${destroying ? nameOf(destroying) : ''}"?`}
        message="Não dá para recuperar depois."
        confirmLabel="Apagar de vez"
        onClose={() => setDestroying(null)}
        onConfirm={async () => {
          if (!destroying) return
          try {
            await api.notes.remove(destroying.id)
            await reload()
            if (destroying.id === openId) back()
          } catch (e) {
            fail(e)
          }
          setDestroying(null)
        }}
      />
    </PageShell>
  )
}
