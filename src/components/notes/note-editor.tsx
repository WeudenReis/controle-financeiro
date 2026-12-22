'use client'

// Editor da nota (Tiptap sobre o documento Yjs da sessão) com a barra de formatos.
import { useEffect, useRef } from 'react'
import { Extension } from '@tiptap/core'
import Collaboration from '@tiptap/extension-collaboration'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { ArrowUUpLeft, ArrowUUpRight, ListBullets, ListChecks, ListNumbers, TextB, TextHTwo, TextItalic, TextStrikethrough, TextUnderline, type Icon } from '@phosphor-icons/react'
import { takeHeldText } from './hold-keyboard'
import { deviceId } from '@/lib/client/device'
import type { NoteSession } from '@/lib/client/note-sync'
import { NOTE_FIELD } from '@/lib/domain/note-text'
import { cn } from '@/lib/utils'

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

interface Tool {
  label: string
  Glyph: Icon
  run: (e: Editor) => void
  on?: (e: Editor) => boolean
  // só no computador (no celular a barra tem 9 lugares)
  wide?: boolean
}

const TOOLS: Tool[] = [
  { label: 'Subtítulo', Glyph: TextHTwo, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), on: (e) => e.isActive('heading', { level: 2 }) },
  { label: 'Negrito', Glyph: TextB, run: (e) => e.chain().focus().toggleBold().run(), on: (e) => e.isActive('bold') },
  { label: 'Itálico', Glyph: TextItalic, run: (e) => e.chain().focus().toggleItalic().run(), on: (e) => e.isActive('italic') },
  { label: 'Sublinhado', Glyph: TextUnderline, run: (e) => e.chain().focus().toggleUnderline().run(), on: (e) => e.isActive('underline') },
  { label: 'Riscado', Glyph: TextStrikethrough, run: (e) => e.chain().focus().toggleStrike().run(), on: (e) => e.isActive('strike') },
  { label: 'Lista de tarefas', Glyph: ListChecks, run: (e) => e.chain().focus().toggleTaskList().run(), on: (e) => e.isActive('taskList') },
  { label: 'Lista', Glyph: ListBullets, run: (e) => e.chain().focus().toggleBulletList().run(), on: (e) => e.isActive('bulletList') },
  { label: 'Lista numerada', Glyph: ListNumbers, run: (e) => e.chain().focus().toggleOrderedList().run(), on: (e) => e.isActive('orderedList') },
  { label: 'Desfazer', Glyph: ArrowUUpLeft, run: (e) => e.chain().focus().undo().run() },
  { label: 'Refazer', Glyph: ArrowUUpRight, run: (e) => e.chain().focus().redo().run(), wide: true },
]

function Toolbar({ editor, keyboard }: { editor: Editor; keyboard: boolean }) {
  const active = useEditorState({ editor, selector: ({ editor: e }) => TOOLS.map((t) => t.on?.(e) ?? false) })
  return (
    <div
      role="toolbar"
      aria-label="Formato do texto"
      className={cn('flex shrink-0 justify-between border-p-line bg-p-surface px-2 max-lg:order-last max-lg:border-t lg:flex-wrap lg:justify-start lg:gap-1 lg:border-b lg:px-4 lg:py-1.5', !keyboard && 'max-lg:pb-safe')}
    >
      {TOOLS.map((t, i) => (
        <button
          key={t.label}
          type="button"
          aria-label={t.label}
          title={t.label}
          aria-pressed={t.on ? active[i] : undefined}
          // o texto não perde o foco (nem o teclado do iPhone fecha)
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => t.run(editor)}
          className={cn(
            'my-1 h-11 w-11 items-center justify-center rounded-ctl transition-colors lg:my-0 lg:h-10 lg:w-10',
            t.wide ? 'hidden lg:inline-flex' : 'inline-flex',
            active[i] ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink hover:bg-p-surface-2',
          )}
        >
          <t.Glyph size={22} weight="bold" aria-hidden />
        </button>
      ))}
    </div>
  )
}

interface NoteEditorProps {
  session: NoteSession
  editable: boolean
  // nota nova: já abre escrevendo
  fresh: boolean
  // teclado do celular aberto
  keyboard: boolean
  onFocusChange: (focused: boolean) => void
}

export function NoteEditor({ session, editable, fresh, keyboard, onFocusChange }: NoteEditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const focusChange = useRef(onFocusChange)
  focusChange.current = onFocusChange

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable,
      extensions: [
        // o desfazer é o do Yjs: só desfaz o que foi escrito neste aparelho
        StarterKit.configure({ undoRedo: false, heading: { levels: [1, 2, 3] }, link: { HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } } }),
        TaskList,
        TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node, checked) => `${checked ? 'Feito' : 'A fazer'}: ${node.textContent || 'item vazio'}` } }),
        Placeholder.configure({ placeholder: ({ editor: e }) => (e.isEmpty ? 'Escreva aqui' : '') }),
        Collaboration.configure({ document: session.doc, field: NOTE_FIELD }),
        CaretMark,
      ],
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

  // Abre no lugar em que a escrita parou. Ao voltar para o app, só acompanha se o outro aparelho escreveu depois.
  useEffect(() => {
    if (!editor) return
    const e = editor
    const goTo = () => {
      if (e.isDestroyed || !box.current) return
      const place = session.place
      if (place) {
        const at = TextSelection.near(e.state.doc.resolve(Math.min(place.pos, e.state.doc.content.size)))
        e.view.dispatch(e.state.tr.setSelection(at).setMeta('addToHistory', false))
        const line = e.view.coordsAtPos(at.head)
        const area = box.current.getBoundingClientRect()
        box.current.scrollTop += line.top - area.top - area.height * 0.4
      }
      mark(e, !e.isFocused && !!place)
    }
    const raf = requestAnimationFrame(() => {
      goTo()
      // no celular o teclado só abre quando a pessoa toca (ou acabou de criar a nota)
      if (e.isEditable && (fresh || window.matchMedia('(min-width: 1024px)').matches)) {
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

  return (
    <>
      {editor && editable && <Toolbar editor={editor} keyboard={keyboard} />}
      <div
        ref={box}
        className="min-h-0 flex-1 cursor-text overflow-y-auto overscroll-contain px-4 pb-10 pt-3 lg:px-8 lg:pt-6"
        // tocar no espaço vazio embaixo continua a nota
        onClick={(ev) => {
          if (ev.target === ev.currentTarget && editable) editor?.commands.focus('end')
        }}
      >
        <EditorContent editor={editor} className="max-w-[72ch]" />
      </div>
    </>
  )
}
