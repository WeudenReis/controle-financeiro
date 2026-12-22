'use client'

// O painel do botão Aa: negrito e companhia em cima, cores de destaque, e os estilos cada um com a sua cara.
import { useEditorState, type Editor } from '@tiptap/react'
import { Check, ListBullets, ListDashes, ListNumbers, Quotes, TextB, TextIndent, TextItalic, TextOutdent, TextStrikethrough, TextUnderline, type Icon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { COLORS, KEYS, currentStyle, indent, onTitleLine, setStyle, type StyleId } from './formats'

const MARKS: { id: string; label: string; key: string; Glyph: Icon; run: (e: Editor) => void }[] = [
  { id: 'bold', label: 'Negrito', key: 'Ctrl+B', Glyph: TextB, run: (e) => e.chain().focus().toggleBold().run() },
  { id: 'italic', label: 'Itálico', key: 'Ctrl+I', Glyph: TextItalic, run: (e) => e.chain().focus().toggleItalic().run() },
  { id: 'underline', label: 'Sublinhado', key: 'Ctrl+U', Glyph: TextUnderline, run: (e) => e.chain().focus().toggleUnderline().run() },
  { id: 'strike', label: 'Tachado', key: 'Ctrl+Shift+X', Glyph: TextStrikethrough, run: (e) => e.chain().focus().toggleStrike().run() },
]

const STYLES: { id: StyleId; label: string; look?: string; lead?: string; Glyph?: Icon }[] = [
  { id: 'titulo', label: 'Título', look: 'text-[22px] font-bold leading-7' },
  { id: 'cabecalho', label: 'Cabeçalho', look: 'text-[18px] font-bold' },
  { id: 'subtitulo', label: 'Subtítulo', look: 'font-bold' },
  { id: 'corpo', label: 'Corpo' },
  { id: 'fixo', label: 'Estilo Fixo', look: 'font-mono text-[14px]' },
  { id: 'marcadores', label: 'Lista com Marcadores', lead: '•', Glyph: ListBullets },
  { id: 'travessoes', label: 'Lista com Travessões', lead: '-', Glyph: ListDashes },
  { id: 'numerada', label: 'Lista Numerada', lead: '1.', Glyph: ListNumbers },
  { id: 'citacao', label: 'Citação em Bloco', lead: '|', Glyph: Quotes },
]

const keep = (e: React.MouseEvent) => e.preventDefault() // o texto não perde o foco nem a seleção

// `compact`: no celular, em fileiras baixas, para o texto continuar à vista em cima do teclado
export function FormatPanel({ editor, compact }: { editor: Editor; compact: boolean }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: currentStyle(e),
      title: onTitleLine(e),
      list: e.isActive('listItem') || e.isActive('taskItem'),
      marks: MARKS.map((m) => e.isActive(m.id)).join(),
      color: e.isActive('highlight') ? (e.getAttributes('highlight').color as string) : null,
    }),
  })
  const on = s.marks.split(',')
  const cell = (active: boolean) => cn('inline-flex flex-1 items-center justify-center rounded-ctl disabled:opacity-40', compact ? 'h-11' : 'h-8', active ? 'bg-n-accent text-n-accent-ink' : 'bg-p-surface-2')
  const button = (label: string, title: string, active: boolean | undefined, Glyph: Icon, run: () => void, disabled = false) => (
    <button key={label} type="button" aria-label={label} title={title} aria-pressed={active} disabled={disabled} onMouseDown={keep} onClick={run} className={cell(!!active)}>
      <Glyph size={compact ? 21 : 18} weight="bold" aria-hidden />
    </button>
  )

  const marks = (
    <div className="flex gap-1" role="group" aria-label="Texto">
      {MARKS.map((m, i) => button(m.label, `${m.label} (${m.key})`, on[i] === 'true', m.Glyph, () => m.run(editor)))}
    </div>
  )
  const colors = (
    <div className="flex items-center gap-1" role="group" aria-label="Destacar">
      {COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          data-cor={c.id}
          aria-label={`Destacar em ${c.label.toLowerCase()}`}
          title={`Destacar em ${c.label.toLowerCase()}`}
          aria-pressed={s.color === c.id}
          onMouseDown={keep}
          onClick={() => (s.color === c.id ? editor.chain().focus().extendMarkRange('highlight').unsetHighlight().run() : editor.chain().focus().setHighlight({ color: c.id }).run())}
          className={cn('flex flex-1 items-center justify-center', compact ? 'h-11' : 'h-8')}
        >
          <span className={cn('flex items-center justify-center rounded-pill', compact ? 'h-7 w-7' : 'h-5 w-5')} style={{ background: 'var(--cor)', color: 'var(--p-surface)' }}>
            {s.color === c.id && <Check size={13} weight="bold" aria-hidden />}
          </span>
        </button>
      ))}
    </div>
  )
  const levels = (
    <>
      {button('Diminuir nível', 'Diminuir nível (Shift+Tab)', undefined, TextOutdent, () => indent(editor, false), !s.list)}
      {button('Aumentar nível', 'Aumentar nível (Tab)', undefined, TextIndent, () => indent(editor, true), !s.list)}
    </>
  )
  // na primeira linha, que é sempre o título, "Corpo" não teria efeito
  const off = (id: StyleId) => id === 'corpo' && s.title

  if (compact)
    return (
      <div className="flex flex-col gap-1.5">
        <div role="group" aria-label="Estilo" className="scrollbar-none -mx-3 flex items-center gap-1.5 overflow-x-auto px-3">
          {STYLES.filter((o) => !o.Glyph).map((o) => (
            <button key={o.id} type="button" aria-pressed={s.style === o.id} disabled={off(o.id)} onMouseDown={keep} onClick={() => setStyle(editor, o.id)} className={cn('h-11 shrink-0 rounded-ctl px-3 text-lg disabled:opacity-40', o.look, s.style === o.id && 'bg-n-accent text-n-accent-ink')}>
              {o.label}
            </button>
          ))}
        </div>
        {marks}
        <div className="flex gap-1" role="group" aria-label="Listas">
          {STYLES.filter((o) => o.Glyph).map((o) => button(o.label, o.label, s.style === o.id, o.Glyph!, () => setStyle(editor, o.id)))}
          {levels}
        </div>
        {colors}
      </div>
    )

  return (
    <div className="flex flex-col gap-1.5">
      {marks}
      {colors}
      <div role="group" aria-label="Estilo" className="border-t border-p-line pt-1.5">
        {STYLES.map((o) => (
          <button key={o.id} type="button" aria-pressed={s.style === o.id} title={KEYS[o.id]} disabled={off(o.id)} onMouseDown={keep} onClick={() => setStyle(editor, o.id)} className="flex min-h-[30px] w-full items-center gap-1.5 rounded-ctl px-1.5 text-left text-[14px] hover:bg-p-surface-2 disabled:opacity-40 disabled:hover:bg-transparent">
            <span className="w-4 shrink-0">{s.style === o.id && <Check size={15} weight="bold" aria-hidden />}</span>
            {o.lead && (
              <span aria-hidden className="w-4 shrink-0 text-center text-p-ink-2">
                {o.lead}
              </span>
            )}
            <span className={cn('truncate', o.look)}>{o.label}</span>
          </button>
        ))}
      </div>
      {s.list && (
        <div className="flex gap-1 border-t border-p-line pt-1.5" role="group" aria-label="Nível da lista">
          {levels}
        </div>
      )}
    </div>
  )
}
