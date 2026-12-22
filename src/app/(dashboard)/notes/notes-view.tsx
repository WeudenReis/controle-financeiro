'use client'

// Notas no desenho do Notas do Mac: pastas, lista e nota em três colunas; no celular, lista e nota em tela cheia.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { flushSync } from 'react-dom'
import useSWR, { mutate } from 'swr'
import { Bell, CaretDown, CaretLeft, DotsThree, Folder as FolderIcon, FolderPlus, MagnifyingGlass, NotePencil, Plus, SidebarSimple, X } from '@phosphor-icons/react'
import type { NoteSummary, NotesList } from '@/types/finance'
import { Menu, type MenuEntry } from '@/components/board/menu'
import { NameSheet } from '@/components/board/name-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { ALL, ANY_TAG, Folders, LOOSE, REMINDERS, TRASH, type PlaceRow } from '@/components/notes/folders'
import { holdKeyboard } from '@/components/notes/hold-keyboard'
import { NoteList, nameOf, type PickMode } from '@/components/notes/note-list'
import { NotePane, type LiveText } from '@/components/notes/note-pane'
import { usePref } from '@/components/notes/use-pref'
import { useMedia } from '@/components/recurring/use-media'
import { ReminderList } from '@/components/reminders/reminder-list'
import { useReminders } from '@/components/reminders/reminder-provider'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { Pagination } from '@/components/ui/pagination'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { deviceId } from '@/lib/client/device'
import { plural } from '@/lib/client/format'
import type { NoteSession } from '@/lib/client/note-sync'
import { isNotesKey } from '@/lib/client/use-continue-note'
import { NOTE_EVENT } from '@/lib/client/use-realtime'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { todayBR } from '@/lib/domain/dates'
import { groupNotes, sameTag, sortNotes, type NoteSort } from '@/lib/domain/notes'
import { isOpen } from '@/lib/domain/reminders'
import { cn } from '@/lib/utils'

// no celular a lista tem páginas; no computador ela rola dentro da coluna, como no Mac
const PAGE = 15
const REFRESH_WAIT_MS = 700
const SORTS: { id: NoteSort; label: string }[] = [
  { id: 'edited', label: 'Data de Edição' },
  { id: 'created', label: 'Data de Criação' },
  { id: 'title', label: 'Título' },
]

const reload = () => mutate(isNotesKey)
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.')

// O servidor não sabe o tamanho da tela: a escolha entre as duas montagens espera o navegador.
export function NotesView() {
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  return ready ? <Notes /> : null
}

interface Draft {
  id: string
  folder_id: string | null
  title: string
  preview: string
  at: string
}

function Notes() {
  const wide = useMedia('(min-width: 1024px)')
  const roomy = useMedia('(min-width: 1280px)')
  const snapshot = useSnapshot().data
  const live = !!snapshot?.realtime
  const rev = snapshot?.rev
  const params = useSearchParams()
  const openId = params.get('n')
  // para depois de uma espera: a pessoa pode já estar em outra nota
  const openNow = useRef(openId)
  openNow.current = openId
  const today = todayBR()
  const reminders = useReminders()
  const openReminders = (reminders.list ?? []).filter(isOpen)

  const [place, setPlace] = useState<string>(ALL)
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState<string[]>([])
  const [sort, setSort] = usePref<NoteSort>('ordem', 'edited', ['edited', 'created', 'title'])
  const [view, setView] = usePref('visao', 'lista', ['lista', 'galeria'] as const)
  const [rail, setRail] = usePref('pastas', 'aberta', ['aberta', 'fechada'] as const)
  // em janela estreita a barra de pastas flutua sobre a lista e fecha sozinha
  const [floating, setFloating] = useState(false)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null)
  const [dropping, setDropping] = useState<{ id: string; name: string } | null>(null)
  const [destroying, setDestroying] = useState<NoteSummary[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [text, setText] = useState<LiveText | null>(null)
  const [tools, setTools] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState<HTMLElement | null>(null)
  // notas criadas aqui que ainda não existem no servidor
  const fresh = useRef(new Map<string, { folder_id: string | null }>())
  const pushed = useRef(0)
  useEffect(() => {
    // o voltar do aparelho ou do navegador também gasta uma entrada nossa
    const gone = () => {
      pushed.current = Math.max(0, pushed.current - 1)
    }
    window.addEventListener('popstate', gone)
    return () => window.removeEventListener('popstate', gone)
  }, [])
  const session = useRef<NoteSession | null>(null)
  const fromList = useRef(false)
  const dragged = useRef<string[]>([])
  const listBox = useRef<HTMLDivElement>(null)
  const searchField = useRef<HTMLInputElement>(null)

  const gallery = view === 'galeria'
  const railOpen = wide && (roomy ? rail === 'aberta' : floating)
  const toggleRail = () => (roomy ? setRail(rail === 'aberta' ? 'fechada' : 'aberta') : setFloating((v) => !v))

  useEffect(() => {
    const next = query.trim()
    if (next === q) return
    const t = setTimeout(() => {
      setQ(next)
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [query, q])

  // a lista inteira alimenta pastas, contadores e a nota aberta; a busca só troca o que aparece na coluna
  const every = { refreshInterval: live ? 0 : 10_000 }
  const { data, error } = useSWR<NotesList, Error>(['notes', ''], () => api.notes.list(''), every)
  const { data: found } = useSWR<NotesList, Error>(q ? ['notes', q] : null, () => api.notes.list(q), { ...every, keepPreviousData: true })
  const hits = q ? found?.notes : undefined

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
  // pasta criada, nota fixada, movida ou apagada em outro aparelho: não gera o aviso acima, mas muda a revisão do app
  const seenRev = useRef(rev)
  useEffect(() => {
    if (rev === seenRev.current) return
    if (seenRev.current !== undefined) refreshSoon()
    seenRev.current = rev
  }, [rev, refreshSoon])

  // A lista do servidor, com o que está sendo escrito agora por cima (título e prévia mudam a cada letra).
  const folders = useMemo(() => data?.folders ?? [], [data])
  const all = useMemo(() => {
    const known = data?.notes ?? []
    const out = known.map((n) => (text && text.id === n.id ? { ...n, title: text.title, preview: text.preview, edited_at: text.at && text.at > n.edited_at ? text.at : n.edited_at } : n))
    if (draft && (draft.id === openId || draft.title) && !known.some((n) => n.id === draft.id))
      out.push({ id: draft.id, folder_id: draft.folder_id, title: draft.title, preview: draft.preview, excerpt: draft.preview, tags: [], pinned: false, edited_at: draft.at, created_at: draft.at, deleted_at: null })
    return out
  }, [data, text, draft, openId])
  // saiu da nota nova sem escrever nada: ela some da lista (o endereço muda um instante depois do rascunho nascer)
  const draftOpen = useRef<string | null>(null)
  useEffect(() => {
    if (!draft) return
    if (draft.id === openId) draftOpen.current = draft.id
    else if (draftOpen.current === draft.id && (!draft.title || data?.notes.some((n) => n.id === draft.id))) setDraft(null)
  }, [draft, openId, data])

  const kept = useMemo(() => all.filter((n) => !n.deleted_at), [all])
  const trashCount = all.length - kept.length
  const tags = useMemo(() => {
    const out: string[] = []
    for (const n of kept) for (const t of n.tags) if (!out.some((o) => sameTag(o, t))) out.push(t)
    return out.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [kept])

  const folder = folders.find((f) => f.id === place)
  const tag = place.startsWith(ANY_TAG) ? place.slice(1) : null
  // pasta apagada em outro aparelho, etiqueta que sumiu ou lixeira vazia: volta para todas
  const there = place === LOOSE || place === REMINDERS || !!folder || (place === TRASH && trashCount > 0) || (tag !== null && (tag ? tags.some((t) => sameTag(t, tag)) : tags.length > 0))
  const where = there ? place : ALL
  const shown = useMemo(() => {
    const inside = (n: NoteSummary) => {
      if (where === TRASH) return !!n.deleted_at
      if (n.deleted_at) return false
      // com os lembretes na coluna, a nota aberta continua a mesma
      if (where === ALL || where === REMINDERS) return true
      if (where === LOOSE) return !n.folder_id
      if (tag !== null) return tag ? n.tags.some((t) => sameTag(t, tag)) : n.tags.length > 0
      return n.folder_id === where
    }
    // a busca olha todas as notas, inclusive as apagadas
    return sortNotes(hits ?? all.filter(inside), sort)
  }, [all, hits, where, tag, sort])
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const current = Math.min(page, pages)
  const groups = groupNotes(wide ? shown : shown.slice((current - 1) * PAGE, current * PAGE), today, sort)

  // a busca é nas notas
  const reminding = where === REMINDERS && !hits
  const folderName = (n: NoteSummary) => (n.deleted_at ? 'Apagadas' : (folders.find((f) => f.id === n.folder_id)?.name ?? 'Notas'))
  const placeName = hits ? 'Resultados' : where === ALL ? 'Todas as Notas' : where === REMINDERS ? 'Lembretes' : where === LOOSE ? 'Notas' : where === TRASH ? 'Apagadas' : where === ANY_TAG ? 'Todas as Etiquetas' : (folder?.name ?? where)
  const countText = reminding ? `${openReminders.length} ${plural(openReminders.length, 'lembrete', 'lembretes')}` : `${shown.length} ${plural(shown.length, 'nota', 'notas')}`

  const folderMenu = (f: { id: string; name: string }): MenuEntry[] => [
    { kind: 'item', key: 'nome', label: 'Renomear Pasta', onSelect: () => setNaming(f) },
    { kind: 'item', key: 'apaga', label: 'Apagar Pasta', danger: true, onSelect: () => setDropping(f) },
    { kind: 'line', key: 'l' },
    { kind: 'item', key: 'nova', label: 'Nova Pasta', onSelect: () => setNaming({ id: null, name: '' }) },
  ]
  const rows: PlaceRow[] = [
    { id: REMINDERS, name: 'Lembretes', count: openReminders.length },
    { id: ALL, name: 'Todas as Notas', count: kept.length },
    ...(folders.length > 0 ? [{ id: LOOSE, name: 'Notas', count: kept.filter((n) => !n.folder_id).length }] : []),
    ...folders.map((f) => ({ id: f.id, name: f.name, count: kept.filter((n) => n.folder_id === f.id).length, menu: folderMenu(f) })),
    ...(trashCount > 0 ? [{ id: TRASH, name: 'Apagadas', count: trashCount }] : []),
  ]

  // endereço muda sem ir ao servidor: a nota abre na hora. No celular, o voltar do aparelho fecha a nota.
  function open(id: string) {
    if (id === openId) return
    if (wide && !gallery) window.history.replaceState(null, '', `/notes?n=${id}`)
    else {
      window.history.pushState(null, '', `/notes?n=${id}`)
      pushed.current++
    }
  }
  function back() {
    setPicked([])
    if (pushed.current > 0) window.history.back()
    else window.history.replaceState(null, '', '/notes')
  }
  function goTo(id: string) {
    setPlace(id)
    setPage(1)
    setPicked([])
    setQuery('')
    setQ('')
    setFloating(false)
    setFoldersOpen(false)
    // a primeira da pasta aparece aberta (o efeito abaixo cuida disso)
    if (wide && openId && id !== REMINDERS) window.history.replaceState(null, '', '/notes')
  }

  function create() {
    const id = crypto.randomUUID()
    const folder_id = folder?.id ?? null
    fresh.current.set(id, { folder_id })
    setDraft({ id, folder_id, title: '', preview: '', at: new Date().toISOString() })
    if (where === TRASH || where === REMINDERS || tag !== null) setPlace(ALL)
    setPage(1)
    setPicked([])
    setQuery('')
    setQ('')
    fromList.current = false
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

  // /notes?lembrar=1 (atalho do app): já abre o lembrete novo
  const remindAsked = params.get('lembrar') === '1'
  const newReminder = () => reminders.create({ text: '', noteId: null })
  const newReminderRef = useRef(newReminder)
  newReminderRef.current = newReminder
  useEffect(() => {
    if (!remindAsked) return
    window.history.replaceState(null, '', '/notes')
    setPlace(REMINDERS)
    newReminderRef.current()
  }, [remindAsked])

  // no computador a primeira nota já aparece aberta
  const first = shown[0]?.id
  useEffect(() => {
    if (wide && !gallery && !openId && !asked && first && !q) window.history.replaceState(null, '', `/notes?n=${first}`)
  }, [wide, gallery, openId, asked, first, q])

  // ── Escolha na lista ──
  // só vale o que está na lista: nota que sumiu ou que a busca não mostra sai da escolha; nota aberta por fora da lista desfaz a escolha
  const chosen = useMemo(() => picked.filter((id) => shown.some((n) => n.id === id)), [picked, shown])
  const many = chosen.length > 1
  useEffect(() => setPicked((p) => (openId && p.length > 0 && !p.includes(openId) ? [] : p)), [openId])
  const selected = many ? chosen : openId && shown.some((n) => n.id === openId) ? [openId] : []
  function pick(n: NoteSummary, mode: PickMode) {
    fromList.current = true
    if (mode === 'one' || !openId || selected.length === 0) {
      setPicked([])
      return open(n.id)
    }
    if (mode === 'add') {
      const next = selected.includes(n.id) ? selected.filter((id) => id !== n.id) : [...selected, n.id]
      setPicked(next.length > 1 ? next : [])
      // a nota aberta saiu da escolha: abre a primeira das que ficaram, por baixo
      if (next.length > 0 && !next.includes(openId)) open(next[0])
      return
    }
    const ids = shown.map((s) => s.id)
    const [a, b] = [ids.indexOf(openId), ids.indexOf(n.id)].sort((x, y) => x - y)
    setPicked(ids.slice(Math.max(0, a), b + 1))
  }
  // a nota aberta fica sempre à vista na lista
  const loaded = !!data
  useEffect(() => {
    if (wide && openId && loaded) listBox.current?.querySelector(`[data-nota="${openId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [wide, openId, loaded, where, sort])
  const focusRow = (id: string) => requestAnimationFrame(() => listBox.current?.querySelector<HTMLElement>(`[data-nota="${id}"]`)?.focus())

  function onListKey(e: React.KeyboardEvent) {
    if (!wide || e.ctrlKey || e.metaKey || e.altKey || !(e.target as HTMLElement).dataset.nota) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const ids = groups.flatMap((g) => g.notes.map((n) => n.id)).filter((id) => listBox.current?.querySelector(`[data-nota="${id}"]`))
      const next = ids[ids.indexOf((e.target as HTMLElement).dataset.nota!) + (e.key === 'ArrowDown' ? 1 : -1)]
      if (!next) return
      setPicked([])
      fromList.current = true
      if (!gallery) open(next)
      focusRow(next)
    } else if (e.key === 'Enter' && !gallery) {
      e.preventDefault()
      document.querySelector<HTMLElement>('.nota')?.focus()
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      const at = (e.target as HTMLElement).dataset.nota!
      const group = selected.includes(at) ? selected : [at]
      void trash(all.filter((n) => group.includes(n.id)))
    }
  }

  // ── Mudanças ──
  async function change(list: NoteSummary[], p: Parameters<typeof api.notes.update>[1], done?: string): Promise<boolean> {
    try {
      for (const n of list) await api.notes.update(n.id, p)
      if (done) toast.success(done)
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      await reload()
    }
  }
  // nota nova que ainda não chegou ao servidor
  const unsaved = (id: string) => draft?.id === id && !data?.notes.some((n) => n.id === id)
  async function trash(asked: NoteSummary[]) {
    // em branco: é só sair dela, e ela some sozinha
    if (asked.length === 1 && unsaved(asked[0].id)) return asked[0].title ? undefined : back()
    const list = asked.filter((n) => !unsaved(n.id))
    if (list.length === 0) return
    const gone = list.filter((n) => n.deleted_at)
    if (gone.length > 0) return setDestroying(gone)
    // a seguinte na lista fica no lugar da apagada
    const ids = shown.map((n) => n.id)
    const next = shown.slice(Math.max(...list.map((n) => ids.indexOf(n.id))) + 1)[0] ?? shown.filter((n) => !list.includes(n)).at(-1)
    const inList = !!listBox.current?.contains(document.activeElement)
    if (!(await change(list, { deleted: true }, list.length === 1 ? 'Nota apagada' : `${list.length} notas apagadas`))) return
    setPicked([])
    if (!list.some((n) => n.id === openNow.current)) return
    if (!wide || gallery || !next) return back()
    fromList.current = inList
    window.history.replaceState(null, '', `/notes?n=${next.id}`)
    if (inList) focusRow(next.id)
  }
  const move = (list: NoteSummary[], to: string) => {
    if (to === TRASH) return void trash(list.filter((n) => !n.deleted_at))
    const folder_id = to === LOOSE ? null : to
    void change(list, { folder_id, ...(list.some((n) => n.deleted_at) && { deleted: false }) })
  }
  async function duplicate(n: NoteSummary) {
    try {
      const id = crypto.randomUUID()
      // a aberta pode ter texto que ainda não subiu: vale o que está na tela
      const local = session.current?.id === n.id ? session.current.copy() : null
      const update = local ?? (await api.notes.sync(n.id, { by: deviceId(), have: '' })).update
      await api.notes.sync(id, { by: deviceId(), have: '', update, create: { folder_id: n.folder_id } })
      await reload()
      setPicked([])
      open(id)
    } catch (e) {
      fail(e)
    }
  }

  function menuOf(n: NoteSummary): MenuEntry[] {
    const list = many && chosen.includes(n.id) ? all.filter((x) => chosen.includes(x.id)) : [n]
    const one = list.length === 1
    const gone = list.filter((x) => x.deleted_at)
    if (gone.length > 0)
      return [
        { kind: 'item', key: 'volta', label: 'Recuperar', onSelect: () => void change(gone, { deleted: false }, gone.length === 1 ? 'Nota recuperada' : 'Notas recuperadas') },
        { kind: 'item', key: 'fim', label: 'Apagar de Vez', danger: true, onSelect: () => setDestroying(gone) },
      ]
    // ainda não foi para o servidor: não há o que mover nem fixar
    if (list.some((x) => unsaved(x.id))) return []
    const pin = !list.every((x) => x.pinned)
    const at = one ? (n.folder_id ?? LOOSE) : null
    return [
      ...(one ? [{ kind: 'item' as const, key: 'lembra', label: 'Lembrar desta Nota…', onSelect: () => reminders.create({ text: nameOf(n), noteId: n.id }) }] : []),
      { kind: 'item', key: 'fixa', label: `${pin ? 'Fixar' : 'Desafixar'} ${one ? 'Nota' : 'Notas'}`, onSelect: () => void change(list, { pinned: pin }) },
      ...(one ? [{ kind: 'item' as const, key: 'dupla', label: 'Duplicar Nota', onSelect: () => void duplicate(n) }] : []),
      ...(folders.length > 0
        ? [
            { kind: 'line' as const, key: 'l1' },
            { kind: 'heading' as const, key: 'h', label: 'Mover para' },
            ...[{ id: LOOSE, name: 'Notas' }, ...folders].map((f) => ({ kind: 'item' as const, key: f.id, label: f.name, checked: f.id === at, disabled: f.id === at, onSelect: () => move(list, f.id) })),
          ]
        : []),
      { kind: 'line', key: 'l2' },
      { kind: 'item', key: 'apaga', label: one ? 'Apagar Nota' : 'Apagar Notas', danger: true, onSelect: () => void trash(list) },
    ]
  }
  const listMenu: MenuEntry[] = [
    { kind: 'item', key: 'lista', label: 'Ver como Lista', checked: !gallery, onSelect: () => setView('lista') },
    { kind: 'item', key: 'galeria', label: 'Ver como Galeria', checked: gallery, onSelect: () => { setView('galeria'); setPicked([]); if (wide) window.history.replaceState(null, '', '/notes') } },
    { kind: 'heading', key: 'h', label: 'Ordenar por' },
    ...SORTS.map((s) => ({ kind: 'item' as const, key: s.id, label: s.label, checked: s.id === sort, onSelect: () => setSort(s.id) })),
    ...(folder && !q ? [{ kind: 'line' as const, key: 'l' }, ...folderMenu(folder)] : []),
  ]

  // o campo nasce e já recebe o foco na mesma tecla: nenhuma letra digitada em seguida se perde
  const openSearch = () => {
    flushSync(() => setSearching(true))
    searchField.current?.focus()
  }

  // ── Atalhos do Mac (o navegador guarda Ctrl+N para ele numa aba; no app instalado funciona) ──
  const keys = useRef((_: KeyboardEvent) => {})
  keys.current = (e) => {
    const k = e.key.toLowerCase()
    const mod = e.ctrlKey || e.metaKey
    if (document.querySelector('[role="dialog"]')) return
    if ((mod && !e.altKey && k === 'n') || (e.altKey && !mod && k === 'n')) {
      e.preventDefault()
      if (e.shiftKey) setNaming({ id: null, name: '' })
      else create()
    } else if (mod && e.altKey && e.code === 'KeyF') {
      e.preventDefault()
      openSearch()
    } else if (mod && e.altKey && e.code === 'KeyS' && wide) {
      e.preventDefault()
      toggleRail()
    } else if (mod && k === 'enter' && openId && (e.target as HTMLElement).closest?.('.nota')) {
      e.preventDefault()
      focusRow(openId)
    }
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e)
    document.addEventListener('keydown', f, true)
    return () => document.removeEventListener('keydown', f, true)
  }, [])

  // ── Partes ──
  const list = reminding ? (
    <ReminderList wide={wide} />
  ) : !data ? (
    error ? (
      <EmptyState icon="Warning" title="Não foi possível carregar as notas" text={error.message}>
        <Button onClick={() => void reload()}>Tentar de novo</Button>
      </EmptyState>
    ) : (
      <div className="flex flex-col gap-2 lg:p-2" aria-busy="true" aria-label="Carregando">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    )
  ) : shown.length === 0 ? (
    <p className="px-4 py-16 text-center text-lg text-p-ink-2">{hits ? 'Nenhum resultado' : 'Nenhuma nota'}</p>
  ) : (
    <NoteList
      groups={groups}
      today={today}
      sort={sort}
      gallery={gallery}
      wide={wide}
      selected={gallery ? chosen : selected}
      query={q}
      folderOf={(n) => (hits || (folders.length > 0 && (where === ALL || tag !== null)) ? folderName(n) : null)}
      menuOf={menuOf}
      onPick={pick}
      onDrag={(n) => (dragged.current = selected.includes(n.id) ? selected : [n.id])}
    />
  )
  const folderList = <Folders places={rows} tags={tags} current={hits ? '' : where} onPick={goTo} onDrop={(to) => move(all.filter((n) => dragged.current.includes(n.id)), to)} />

  const openNote = all.find((n) => n.id === openId)
  const pane = openId && !many && (
    <NotePane
      key={openId}
      id={openId}
      create={fresh.current.get(openId)}
      summary={openNote}
      live={live}
      small={!wide}
      focus={!fromList.current}
      query={q}
      menu={openNote ? menuOf(openNote) : []}
      slots={{ tools, more }}
      sessionRef={session}
      onBack={back}
      onText={(t) => {
        setText(t)
        setDraft((d) => (d && d.id === t.id ? { ...d, title: t.title, preview: t.preview } : d))
      }}
      onSaved={() => {
        fresh.current.delete(openId)
        refreshSoon()
      }}
      onRestore={() => openNote && void change([openNote], { deleted: false }, 'Nota recuperada')}
    />
  )

  const dialogs = (
    <>
      <NameSheet
        open={naming !== null}
        title={naming?.id ? 'Renomear Pasta' : 'Nova Pasta'}
        label="Nome"
        initial={naming?.name}
        confirmLabel="OK"
        onClose={() => setNaming(null)}
        onSubmit={async (name) => {
          try {
            if (naming?.id) await api.notes.renameFolder(naming.id, name)
            else {
              const f = await api.notes.createFolder(name)
              await reload()
              goTo(f.id)
            }
            setNaming(null)
            void reload()
          } catch (e) {
            fail(e)
          }
        }}
      />
      <ConfirmDialog
        open={dropping !== null}
        title={`Apagar a pasta ${dropping?.name ?? ''}?`}
        message="As notas dela continuam em Notas."
        confirmLabel="Apagar Pasta"
        onClose={() => setDropping(null)}
        onConfirm={async () => {
          if (!dropping) return
          try {
            await api.notes.removeFolder(dropping.id)
            if (place === dropping.id) setPlace(ALL)
            setDropping(null)
            void reload()
          } catch (e) {
            fail(e)
          }
        }}
      />
      <ConfirmDialog
        open={destroying !== null}
        title={destroying && destroying.length > 1 ? `Apagar ${destroying.length} notas de vez?` : 'Apagar esta nota de vez?'}
        message="Não dá para recuperar depois."
        confirmLabel="Apagar"
        onClose={() => setDestroying(null)}
        onConfirm={async () => {
          if (!destroying) return
          try {
            for (const n of destroying) await api.notes.remove(n.id)
            setDestroying(null)
            // a lista nova chega antes de sair da nota: senão a primeira dela, já apagada, abriria de novo
            await reload()
            setPicked([])
            if (destroying.some((n) => n.id === openNow.current)) back()
          } catch (e) {
            fail(e)
            void reload()
          }
        }}
      />
    </>
  )

  if (!wide)
    return (
      <PageShell
        title="Notas"
        actionOnMobile="barra"
        action={
          reminding ? (
            <Button onClick={newReminder}>
              <Bell size={18} weight="fill" aria-hidden />
              Novo lembrete
            </Button>
          ) : (
            <Button onClick={create}>
              <NotePencil size={18} weight="fill" aria-hidden />
              Nova nota
            </Button>
          )
        }
      >
        <div className="notas-tema -mx-4 -my-4 flex min-h-[calc(100dvh-128px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-3 rounded-t-[24px] bg-n-side px-4 py-4">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setFoldersOpen(true)} aria-haspopup="dialog" className="flex h-11 min-w-0 flex-1 items-center gap-2 text-left">
              {reminding ? <Bell size={24} aria-hidden className="shrink-0 text-n-accent" /> : <FolderIcon size={24} aria-hidden className="shrink-0 text-n-accent" />}
              <span className="truncate text-xl font-bold">{placeName}</span>
              <CaretDown size={14} weight="bold" aria-hidden className="shrink-0 text-p-ink-2" />
              {!reminding && <span className="ml-auto shrink-0 pl-2 text-sm text-p-ink-2">{countText}</span>}
            </button>
            <button type="button" aria-label={`Lembretes: ${openReminders.length}`} aria-pressed={reminding} onClick={() => goTo(reminding ? ALL : REMINDERS)} className={cn('flex h-11 min-w-11 items-center justify-center gap-1 rounded-pill px-2.5', reminding && 'bg-n-pick-off')}>
              <Bell size={22} aria-hidden className={openReminders.some((r) => r.due_at) ? 'text-p-out' : 'text-n-accent'} weight={openReminders.some((r) => r.due_at) ? 'fill' : 'regular'} />
              {openReminders.length > 0 && <span className="tabular text-sm font-semibold">{openReminders.length}</span>}
            </button>
            {!reminding && <Menu mac label="Opções da lista" items={listMenu} className="-mr-2" />}
          </div>
          <div className="relative">
            <MagnifyingGlass size={19} weight="bold" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
            <Input type="search" aria-label="Buscar nas notas" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} className="border-transparent pl-10" />
          </div>
          <div>{list}</div>
          {!reminding && <Pagination page={current} pageSize={PAGE} total={shown.length} onChange={setPage} label="notas" />}
        </div>
        {pane}
        <Sheet open={foldersOpen} onClose={() => setFoldersOpen(false)} title="Pastas">
          <div className="notas-tema flex flex-col gap-2 pb-2">
            {folderList}
            <button type="button" onClick={() => { setFoldersOpen(false); setNaming({ id: null, name: '' }) }} className="flex h-11 items-center gap-2 rounded-[8px] px-2 text-base text-n-link">
              <FolderPlus size={20} aria-hidden />
              Nova Pasta
            </button>
          </div>
        </Sheet>
        {dialogs}
      </PageShell>
    )

  const round = 'notas-capsula notas-botao shrink-0'
  const railToggle = (
    <button type="button" aria-label={railOpen ? 'Esconder pastas' : 'Mostrar pastas'} title={`${railOpen ? 'Esconder' : 'Mostrar'} pastas (Ctrl+Alt+S)`} aria-expanded={railOpen} onClick={toggleRail} className={cn(round, 'aria-expanded:bg-p-surface')}>
      <SidebarSimple size={20} aria-hidden />
    </button>
  )
  // com as pastas abertas a busca é só a lupa, e abre ao clicar (igual ao Mac)
  const field = searching || !!query || !railOpen || !roomy
  const compose = (
    <button type="button" aria-label="Nova nota" title="Nova nota (Alt+N)" onClick={create} className={round}>
      <NotePencil size={20} aria-hidden />
    </button>
  )
  const search = field ? (
    <div className="notas-capsula relative min-w-[120px] max-w-[280px] flex-1 focus-within:!shadow-[0_0_0_3px_var(--n-ring)]">
      <MagnifyingGlass size={17} aria-hidden className="pointer-events-none absolute left-3 text-p-ink-2" />
      <input
        ref={searchField}
        type="search"
        aria-label="Buscar nas notas"
        placeholder="Buscar"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onBlur={() => setSearching(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQuery('')
            e.currentTarget.blur()
          } else if (e.key === 'ArrowDown' && shown[0]) {
            e.preventDefault()
            fromList.current = true
            open(shown[0].id)
            focusRow(shown[0].id)
          }
        }}
        className="h-full w-full min-w-0 bg-transparent pl-9 pr-8 text-[14px] !outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {query && (
        <button type="button" aria-label="Limpar a busca" onClick={() => { setQuery(''); searchField.current?.focus() }} className="absolute right-1 flex h-7 w-7 items-center justify-center rounded-pill text-p-ink-2">
          <X size={14} weight="bold" aria-hidden />
        </button>
      )}
    </div>
  ) : (
    <button type="button" aria-label="Buscar nas notas" title="Buscar (Ctrl+Alt+F)" onClick={openSearch} className={round}>
      <MagnifyingGlass size={19} aria-hidden />
    </button>
  )
  return (
    <div className="notas-tema fixed inset-y-0 left-[240px] right-0 z-10 flex bg-p-surface">
      <h1 className="sr-only">Notas</h1>

      {railOpen && !roomy && <div aria-hidden className="absolute inset-0 z-20" onClick={() => setFloating(false)} />}
      {railOpen && (
        <aside aria-label="Pastas" className={cn('flex w-[224px] shrink-0 flex-col bg-n-side', roomy ? 'border-r border-p-line' : 'absolute inset-y-0 left-0 z-30 shadow-float')}>
          <div className="flex h-14 shrink-0 items-center justify-end gap-2 px-3">
            <button type="button" aria-label="Nova Pasta" title="Nova Pasta (Alt+Shift+N)" onClick={() => setNaming({ id: null, name: '' })} className={round}>
              <FolderPlus size={20} aria-hidden />
            </button>
            {railToggle}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-1">{folderList}</div>
        </aside>
      )}

      {(!gallery || !openId) && (
        <section aria-label="Lista de notas" className={cn('flex min-w-0 flex-col', gallery ? 'flex-1' : 'w-[272px] shrink-0 border-r border-p-line 2xl:w-[320px]')}>
          <div className="flex h-14 shrink-0 items-center gap-2 px-3">
            {(!railOpen || !roomy) && railToggle}
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-[14px] font-bold leading-[18px]">{placeName}</p>
              <p className="text-xs leading-[15px] text-p-ink-2" aria-live="polite">
                {countText}
              </p>
            </div>
            {reminding ? (
              <button type="button" aria-label="Novo lembrete" title="Novo lembrete" onClick={newReminder} className={round}>
                <Plus size={19} aria-hidden />
              </button>
            ) : (
              <Menu mac bare label="Opções da lista" items={listMenu} className={round}>
                <DotsThree size={22} weight="bold" aria-hidden />
              </Menu>
            )}
            {gallery && (
              <>
                {compose}
                {search}
              </>
            )}
          </div>
          <div ref={listBox} onKeyDown={onListKey} className="notas-lista min-h-0 flex-1 overflow-y-auto px-2 pb-6">
            {list}
          </div>
        </section>
      )}

      {(!gallery || openId) && (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-14 shrink-0 items-center gap-2 px-3">
            {gallery && (
              <button type="button" aria-label="Voltar para a galeria" title="Voltar para a galeria" onClick={back} className={round}>
                <CaretLeft size={19} weight="bold" aria-hidden />
              </button>
            )}
            {compose}
            <div ref={setTools} className="flex min-w-0 flex-1 justify-center" />
            <div ref={setMore} className="shrink-0" />
            {!gallery && search}
          </div>
          {many ? (
            <p className="flex flex-1 items-center justify-center pb-14 text-xl font-semibold text-p-ink-2">{chosen.length} notas selecionadas</p>
          ) : (
            pane || null
          )}
        </div>
      )}
      {dialogs}
    </div>
  )
}
