// Lembrete preso a uma linha da nota: o id vai no parágrafo, e a etiqueta com a hora é só enfeite no fim da linha.
import { Extension, type Editor } from '@tiptap/core'
import type { Node as Doc } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ySyncPluginKey } from '@tiptap/y-tiptap'
import { LINE_MARK } from '@/lib/domain/note-text'

const LINES = ['paragraph', 'heading', 'codeBlock']

export interface Chip {
  label: string
  // passou da hora e espera ser concluído
  late: boolean
  alarm: boolean
}
export type Chips = Record<string, Chip>

const chipsKey = new PluginKey<{ chips: Chips; set: DecorationSet }>('notaLembretes')

interface Line {
  pos: number
  text: string
  id: string | null
}
const clean = (n: Doc) => n.textContent.replace(/\s+/g, ' ').trim()
const toLine = (n: Doc, pos: number): Line => ({ pos, text: clean(n), id: (n.attrs[LINE_MARK] as string | null) ?? null })

function linesOf(doc: Doc): Line[] {
  const out: Line[] = []
  doc.descendants((n, pos) => {
    if (n.isTextblock && LINES.includes(n.type.name)) out.push(toLine(n, pos))
    return !n.isTextblock
  })
  return out
}

// A linha do cursor.
export function lineAt(e: Editor): Line | null {
  const { $from } = e.state.selection
  return $from.depth > 0 && LINES.includes($from.parent.type.name) ? toLine($from.parent, $from.before()) : null
}

// fora do desfazer: Ctrl+Z desfaz o que foi escrito, e não o lembrete
const quiet = (tr: Transaction) => tr.setMeta('addToHistory', false)

export function markLine(e: Editor, pos: number, id: string) {
  e.view.dispatch(quiet(e.state.tr.setNodeAttribute(pos, LINE_MARK, id)))
}
export function unmarkLine(e: Editor, id: string) {
  if (e.isDestroyed) return
  const tr = e.state.tr
  for (const l of linesOf(tr.doc)) if (l.id === id) tr.setNodeAttribute(l.pos, LINE_MARK, null)
  if (tr.docChanged) e.view.dispatch(quiet(tr))
}

// O id tem de ficar em uma linha só, a do texto dele. Trocar o estilo ou juntar com a linha de cima perde o id; dividir
// ou copiar a linha repete. Linha apagada de verdade não tem para onde ir.
export function keepMarks(before: Doc, tr: Transaction, move: (pos: number) => number): boolean {
  const old = linesOf(before)
  const marked = old.filter((l) => l.id && l.text)
  if (marked.length === 0) return false
  const now = linesOf(tr.doc)
  const times = (list: Line[], text: string) => list.filter((l) => l.text === text).length
  let changed = false
  const mark = (l: Line, id: string | null) => {
    tr.setNodeAttribute(l.pos, LINE_MARK, id)
    l.id = id
    changed = true
  }
  for (const { id, text, pos } of marked) {
    const at = move(pos)
    const near = (a: Line, b: Line) => Math.abs(a.pos - at) - Math.abs(b.pos - at)
    const holders = now.filter((l) => l.id === id)
    const same = times(now, text) >= times(old, text) ? now.filter((l) => !l.id && l.text === text) : []
    const joined = now.filter((l) => !l.id && l.text !== text && l.text.endsWith(text) && l.pos < at && at <= l.pos + tr.doc.nodeAt(l.pos)!.nodeSize)
    const to = holders.filter((l) => l.text).sort(near)[0] ?? same.sort(near)[0] ?? joined[0] ?? holders[0]
    for (const l of holders) if (l !== to) mark(l, null)
    if (to && to.id !== id) mark(to, id)
  }
  return changed
}

function decorate(doc: Doc, chips: Chips, onOpen: (id: string) => void): DecorationSet {
  const out: Decoration[] = []
  const seen = new Set<string>()
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    const id = n.attrs[LINE_MARK] as string | null | undefined
    // a linha copiada leva o id junto: vale a primeira
    if (!id || !Object.hasOwn(chips, id) || seen.has(id)) return false
    seen.add(id)
    const { label, late, alarm } = chips[id]
    out.push(
      Decoration.widget(
        pos + n.nodeSize - 1,
        () => {
          const el = document.createElement('button')
          el.type = 'button'
          el.tabIndex = -1
          el.className = 'nota-lembrete'
          el.contentEditable = 'false'
          el.dataset.id = id
          if (late) el.dataset.atrasado = '1'
          if (alarm) el.dataset.despertador = '1'
          el.textContent = label
          el.setAttribute('aria-label', `${alarm ? 'Despertador' : 'Lembrete'}: ${label}`)
          el.addEventListener('mousedown', (ev) => ev.preventDefault())
          el.addEventListener('click', () => onOpen(id))
          return el
        },
        { side: 2, key: `lembrete:${id}:${label}:${late}:${alarm}`, ignoreSelection: true },
      ),
    )
    return false
  })
  return DecorationSet.create(doc, out)
}

export function showChips(e: Editor, chips: Chips) {
  if (e.isDestroyed || JSON.stringify(chipsKey.getState(e.state)?.chips) === JSON.stringify(chips)) return
  e.view.dispatch(quiet(e.state.tr.setMeta(chipsKey, chips)))
}

const remote = (t: Transaction) => !!(t.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined)?.isChangeOrigin

export const LineReminders = Extension.create<{ onOpen: (id: string) => void }>({
  name: 'notaLembretes',
  addOptions: () => ({ onOpen: () => undefined }),
  addGlobalAttributes() {
    return [
      {
        types: LINES,
        attributes: {
          [LINE_MARK]: {
            default: null,
            keepOnSplit: false,
            parseHTML: (el: HTMLElement) => el.dataset.lembrete || null,
            renderHTML: (a) => (a[LINE_MARK] ? { 'data-lembrete': a[LINE_MARK] as string } : {}),
          },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    const { onOpen } = this.options
    return [
      new Plugin({
        key: chipsKey,
        state: {
          init: () => ({ chips: {} as Chips, set: DecorationSet.empty }),
          apply: (tr, old) => {
            const chips = (tr.getMeta(chipsKey) as Chips | undefined) ?? old.chips
            return tr.docChanged || chips !== old.chips ? { chips, set: decorate(tr.doc, chips, onOpen) } : old
          },
        },
        props: { decorations: (s: EditorState) => chipsKey.getState(s)?.set },
        appendTransaction(trs, old, state) {
          // o que veio de outro aparelho já veio com a marca no lugar certo
          if (!trs.some((t) => t.docChanged) || trs.some(remote)) return null
          const tr = state.tr
          return keepMarks(old.doc, tr, (pos) => trs.reduce((p, t) => t.mapping.map(p, 1), pos)) ? tr : null
        },
      }),
    ]
  },
})
