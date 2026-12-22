'use client'

// O texto da nota (Tiptap sobre o documento Yjs da sessão) e a barra de ferramentas dele.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Extension } from '@tiptap/core'
import Collaboration from '@tiptap/extension-collaboration'
import { Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { ArrowUUpLeft, ArrowUUpRight, Bell, DotsThree, Export, LinkSimple, ListChecks, Table, TextAa, type Icon } from '@phosphor-icons/react'
import { Menu, MenuPanel, type MenuAnchor, type MenuEntry } from '@/components/board/menu'
import { useReminders } from '@/components/reminders/reminder-provider'
import { toast } from '@/components/ui/toast'
import { deviceId } from '@/lib/client/device'
import type { NoteSession } from '@/lib/client/note-sync'
import { NOTE_FIELD } from '@/lib/domain/note-text'
import { longDate } from '@/lib/domain/notes'
import { isOpen, REMINDER_TEXT_MAX, repeatText, shownAt, whenText } from '@/lib/domain/reminders'
import { cn } from '@/lib/utils'
import { checkAll, checkedToEnd, hasChecks, highlightSearch, insertTable, KEYS, noteExtensions, removeChecked, setStyle, visibleSpot } from './formats'
import { FormatPanel } from './format-panel'
import { takeHeldText } from './hold-keyboard'
import { lineAt, markLine, showChips, unmarkLine, type Chips } from './line-reminders'
import { LinkSheet } from './link-sheet'
import { noteAsText, printNote } from './share'
import { TableHandles, tableMenu } from './table-tools'

const markKey = new PluginKey<boolean>('marca')

// Fora do editor o navegador esconde o cursor: esta marca mostra onde a escrita parou.
const CaretMark = Extension.create({
  name: 'marca',
  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key: markKey,
        state: { init: () => false, apply: (tr, on) => (tr.getMeta(markKey) as boolean | undefined) ?? on },
        props: {
          decorations(state) {
            if (!markKey.getState(state)) return null
            return DecorationSet.create(state.doc, [
              Decoration.widget(state.selection.head, () => {
                const el = document.createElement('span')
                el.className = 'nota-marca'
                el.setAttribute('aria-hidden', 'true')
                return el
              }),
            ])
          },
        },
      }),
    ]
  },
})

const mark = (editor: Editor, on: boolean) => {
  if (!editor.isDestroyed && markKey.getState(editor.state) !== on) editor.view.dispatch(editor.state.tr.setMeta(markKey, on).setMeta('addToHistory', false))
}

const keep = (e: React.MouseEvent) => e.preventDefault() // o texto não perde o foco (nem o teclado do iPhone fecha)

// ── Barra: Aa, checklist, tabela, link, lembrete ──
function Tools({ editor, small, chips, onLink, onRemind }: { editor: Editor; small: boolean; chips: Chips; onLink: () => void; onRemind: () => void }) {
  const [panel, setPanel] = useState(false)
  const [table, setTable] = useState<MenuAnchor | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const tableButton = useRef<HTMLButtonElement>(null)
  const s = useEditorState({ editor, selector: ({ editor: e }) => ({ checks: e.isActive('taskList'), table: e.isActive('table'), link: e.isActive('link'), line: lineAt(e)?.id ?? '' }) })

  useEffect(() => {
    if (!panel) return
    const down = (e: PointerEvent) => {
      // no celular dá para escolher outro trecho com o painel aberto; ele fecha pelo Aa
      if (!small && !root.current?.contains(e.target as Node)) setPanel(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPanel(false)
      editor.commands.focus()
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', esc)
    }
  }, [panel, small, editor])

  const button = (label: string, hint: string | undefined, Glyph: Icon, run: () => void, state: { pressed?: boolean; expanded?: boolean } = {}, ref?: React.Ref<HTMLButtonElement>) => (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={hint ? `${label} (${hint})` : label}
      aria-pressed={state.pressed}
      aria-expanded={state.expanded}
      onMouseDown={keep}
      onClick={run}
      className={cn('notas-botao', small ? 'my-1 !h-11 !min-w-[48px]' : 'w-10')}
    >
      <Glyph size={small ? 25 : 21} aria-hidden />
    </button>
  )

  return (
    <div ref={root} role="toolbar" aria-label="Formato do texto" className={small ? 'shrink-0' : 'relative'}>
      {panel && (
        <div role="group" aria-label="Formatar texto" className={cn('notas-tema notas-painel bg-p-surface', small ? 'border-t border-p-line p-3' : 'p-anim-pop absolute left-0 top-[42px] z-50 w-[250px] rounded-card border border-p-line p-2 shadow-float')}>
          <FormatPanel editor={editor} compact={small} />
        </div>
      )}
      <div className={small ? 'flex justify-between border-t border-p-line px-2' : 'notas-capsula'}>
        {button('Formatar texto', undefined, TextAa, () => setPanel((v) => !v), { expanded: panel })}
        {button('Checklist', KEYS.checklist, ListChecks, () => setStyle(editor, 'checklist'), { pressed: s.checks })}
        {button(s.table ? 'Opções da tabela' : 'Tabela', KEYS.tabela, Table, () => (s.table ? setTable(table ? null : tableButton.current!.getBoundingClientRect()) : insertTable(editor)), { pressed: s.table }, tableButton)}
        {button('Link', KEYS.link, LinkSimple, onLink, { pressed: s.link })}
        {button('Lembrete', KEYS.lembrete, Bell, onRemind, { pressed: Object.hasOwn(chips, s.line) })}
        {small && button('Desfazer', undefined, ArrowUUpLeft, () => editor.chain().focus().undo().run())}
        {small && button('Refazer', undefined, ArrowUUpRight, () => editor.chain().focus().redo().run())}
      </div>
      {table && <MenuPanel mac label="Opções da tabela" items={tableMenu(editor)} anchor={table} owner={tableButton} onClose={() => setTable(null)} />}
    </div>
  )
}

// ── Compartilhar e mais opções ──
function More({ editor, title, editable, items }: { editor: Editor; title: string; editable: boolean; items: MenuEntry[] }) {
  const checks = useEditorState({ editor, selector: ({ editor: e }) => hasChecks(e.state.doc) })
  const run = (f: (tr: Transaction) => Transaction) => editor.view.dispatch(f(editor.state.tr))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(noteAsText(editor.state.doc))
      toast.success('Nota copiada')
    } catch {
      toast.error('Não foi possível copiar.')
    }
  }
  const share: MenuEntry[] = [
    ...(typeof navigator !== 'undefined' && 'share' in navigator ? [{ kind: 'item' as const, key: 'envia', label: 'Compartilhar…', onSelect: () => void navigator.share({ title, text: noteAsText(editor.state.doc) }).catch(() => undefined) }] : []),
    { kind: 'item', key: 'copia', label: 'Copiar Nota', onSelect: () => void copy() },
    { kind: 'item', key: 'imprime', label: 'Imprimir ou salvar PDF', onSelect: () => printNote(editor.getHTML(), title) },
  ]
  const list: MenuEntry[] =
    checks && editable
      ? [
          { kind: 'item', key: 'c1', label: 'Marcar Todas', onSelect: () => run((tr) => checkAll(tr, true)) },
          { kind: 'item', key: 'c2', label: 'Desmarcar Tudo', onSelect: () => run((tr) => checkAll(tr, false)) },
          { kind: 'item', key: 'c3', label: 'Mover Marcadas para o Fim', onSelect: () => run(checkedToEnd) },
          { kind: 'item', key: 'c4', label: 'Apagar Marcadas', danger: true, onSelect: () => run(removeChecked) },
        ]
      : []
  const last = items.at(-1)
  return (
    <div className="notas-capsula max-lg:!bg-transparent max-lg:!shadow-none">
      <Menu mac bare label="Compartilhar" items={share} className="notas-botao w-10 max-lg:!h-11 max-lg:w-11">
        <Export size={21} aria-hidden />
      </Menu>
      {items.length > 0 && (
        <Menu mac bare label="Opções da nota" items={list.length > 0 && last ? [...items.slice(0, -1), ...list, { kind: 'line', key: 'c9' }, last] : items} className="notas-botao w-10 max-lg:!h-11 max-lg:w-11">
          <DotsThree size={24} weight="bold" aria-hidden />
        </Menu>
      )}
    </div>
  )
}

export interface NoteSlots {
  // onde a barra de formatos e o par compartilhar/opções aparecem (a barra de cima é da tela, não do editor)
  tools: HTMLElement | null
  more: HTMLElement | null
}

interface NoteEditorProps {
  session: NoteSession
  editable: boolean
  // nota nova: já abre escrevendo
  fresh: boolean
  // computador: abre com o cursor no texto (quem escolheu pela lista continua na lista, como no Mac)
  focus: boolean
  // celular
  small: boolean
  // teclado do celular aberto
  keyboard: boolean
  // termo da busca, para marcar no texto
  query: string
  title: string
  dates: { edited: string; created: string } | null
  status: React.ReactNode
  slots: NoteSlots
  menu: MenuEntry[]
  onFocusChange: (focused: boolean) => void
}

export function NoteEditor({ session, editable, fresh, small, keyboard, focus, query, title, dates, status, slots, menu, onFocusChange }: NoteEditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const focusChange = useRef(onFocusChange)
  focusChange.current = onFocusChange
  const focusAtStart = useRef(focus && !small)
  const [linking, setLinking] = useState(false)
  const [created, setCreated] = useState(false)
  const reminders = useReminders()
  // o editor nasce uma vez só: ele chama sempre a versão de agora
  const asks = useRef({ remind: () => undefined as void, open: (_: string) => undefined as void })

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable,
      extensions: [...noteExtensions({ onLink: () => setLinking(true), onRemind: () => asks.current.remind(), onReminder: (id) => asks.current.open(id) }), Collaboration.configure({ document: session.doc, field: NOTE_FIELD }), CaretMark],
      editorProps: { attributes: { class: 'nota', 'aria-label': 'Texto da nota', 'aria-multiline': 'true', role: 'textbox', autocapitalize: 'sentences' } },
      onSelectionUpdate: ({ editor: e }) => {
        if (e.isFocused) session.moved(e.state.selection.head)
      },
      onFocus: ({ editor: e }) => {
        mark(e, false)
        focusChange.current(true)
      },
      onBlur: ({ editor: e }) => {
        mark(e, true)
        focusChange.current(false)
      },
    },
    [session],
  )

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable)
  }, [editor, editable])

  useEffect(() => {
    if (editor) highlightSearch(editor, query)
  }, [editor, query])

  // ── Lembretes desta nota ──
  const mine = useMemo(() => (reminders.list ?? []).filter((r) => r.note_id === session.id), [reminders.list, session.id])
  const chips = useMemo<Chips>(() => Object.fromEntries(mine.filter((r) => r.line && isOpen(r)).map((r) => [r.id, { label: whenText(shownAt(r), reminders.now), late: !!r.due_at, alarm: r.alarm }])), [mine, reminders.now])
  useEffect(() => {
    if (editor) showChips(editor, chips)
  }, [editor, chips])

  asks.current.open = (id) => {
    const r = mine.find((x) => x.id === id)
    if (r) reminders.edit(r)
  }
  asks.current.remind = () => {
    if (!editor || !editable) return
    const line = lineAt(editor)
    const known = mine.find((r) => r.line && r.id === line?.id)
    if (known) return reminders.edit(known)
    // o servidor precisa ter a nota (e a linha marcada) antes do lembrete
    const saved = async () => {
      await session.sync()
      if (session.snapshot() !== 'ready') throw new Error('Sem internet. O lembrete precisa dela para ser salvo.')
    }
    // linha em branco: o lembrete é da nota inteira
    if (!line?.text) {
      const blank = session.isEmpty()
      return reminders.create({ text: blank ? '' : title, noteId: blank ? null : session.id, prepare: async () => (await saved(), () => undefined) })
    }
    reminders.create({
      text: line.text.slice(0, REMINDER_TEXT_MAX),
      noteId: session.id,
      line: true,
      prepare: async (id) => {
        // a nota pode ter mudado em outro aparelho com a folha aberta
        const at = lineAt(editor)
        if (!at?.text) throw new Error('A linha mudou. Toque nela e tente de novo.')
        markLine(editor, at.pos, id)
        const undo = () => unmarkLine(editor, id)
        await saved().catch((e: unknown) => {
          undo()
          throw e
        })
        return undo
      },
    })
  }

  // Abre no lugar em que a escrita parou. Ao voltar para o app, só acompanha se o outro aparelho escreveu depois.
  useEffect(() => {
    if (!editor) return
    const e = editor
    const goTo = () => {
      if (e.isDestroyed || !box.current) return
      const place = session.place
      if (place) {
        const at = TextSelection.near(e.state.doc.resolve(visibleSpot(e.state.doc, Math.min(place.pos, e.state.doc.content.size))))
        e.view.dispatch(e.state.tr.setSelection(at).setMeta('addToHistory', false))
        const line = e.view.coordsAtPos(at.head)
        const area = box.current.getBoundingClientRect()
        box.current.scrollTop += line.top - area.top - area.height * 0.4
      }
      mark(e, !e.isFocused && !!place)
    }
    const raf = requestAnimationFrame(() => {
      goTo()
      // no celular o teclado só abre quando a pessoa toca (ou acabou de criar a nota); com um lembrete aberto por cima, nunca
      if (e.isEditable && (fresh || focusAtStart.current) && !document.querySelector('[role="dialog"]')) {
        e.commands.focus(undefined, { scrollIntoView: false })
        const typed = takeHeldText()
        if (typed) e.view.dispatch(e.state.tr.insertText(typed))
      }
    })
    let away = ''
    const visible = () => {
      if (document.visibilityState === 'hidden') {
        away = new Date().toISOString()
        session.leave()
        return
      }
      void session.sync().then(() => {
        const p = session.place
        if (p && p.by !== deviceId() && p.at > away) goTo()
      })
    }
    const hide = () => session.leave()
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pagehide', hide)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pagehide', hide)
    }
  }, [editor, session, fresh])

  // com o teclado abrindo, a linha do cursor continua à vista
  useEffect(() => {
    if (!keyboard || !editor?.isFocused || !box.current) return
    const line = editor.view.coordsAtPos(editor.state.selection.head)
    const area = box.current.getBoundingClientRect()
    if (line.bottom > area.bottom - 24) box.current.scrollTop += line.bottom - area.bottom + 48
  }, [keyboard, editor])

  const tools = editor && editable && <Tools editor={editor} small={small} chips={chips} onLink={() => setLinking(true)} onRemind={() => asks.current.remind()} />
  return (
    <>
      {editor && slots.more && createPortal(<More editor={editor} title={title} editable={editable} items={menu} />, slots.more)}
      {!small && tools && slots.tools && createPortal(tools, slots.tools)}
      <div
        ref={box}
        data-texto
        className="min-h-0 flex-1 cursor-text overflow-y-auto overscroll-contain px-5 pb-16 pt-2 lg:px-8"
        // tocar no espaço vazio embaixo continua a nota
        onClick={(ev) => {
          if (ev.target === ev.currentTarget && editable) editor?.commands.focus('end')
        }}
      >
        <div className="flex min-h-[28px] cursor-default flex-wrap items-center justify-center gap-x-3 pb-1 text-xs font-medium text-p-ink-2">
          {dates && (
            <button type="button" title="Alternar entre criação e edição" onClick={() => setCreated((v) => !v)} className="py-1">
              {created ? `Criada: ${longDate(dates.created)}` : longDate(dates.edited)}
            </button>
          )}
          {mine
            .filter((r) => !r.line && isOpen(r))
            .map((r) => (
              <button key={r.id} type="button" title={repeatText(r) || undefined} onClick={() => reminders.edit(r)} className="nota-lembrete !ml-0 max-w-full truncate" data-atrasado={r.due_at ? '1' : undefined} data-despertador={r.alarm ? '1' : undefined}>
                {r.text === title ? '' : `${r.text}, `}
                {whenText(shownAt(r), reminders.now)}
              </button>
            ))}
          {status}
        </div>
        <div ref={frame} className="relative mx-auto max-w-[820px]">
          <EditorContent editor={editor} />
          {editor && editable && !small && <TableHandles editor={editor} frame={frame} />}
        </div>
      </div>
      {small && tools && <div className={cn('shrink-0 bg-p-surface', !keyboard && 'pb-safe')}>{tools}</div>}
      {editor && linking && <LinkSheet editor={editor} onClose={() => setLinking(false)} />}
    </>
  )
}
