// Formatos da nota além do básico do Tiptap, com os nomes e atalhos do Notas do Mac:
// lista com travessões, destaque em cinco cores, tabela, seção que recolhe, contas e etiquetas coloridas.
import { Extension, wrappingInputRule, type Editor } from '@tiptap/core'
import { Highlight } from '@tiptap/extension-highlight'
import { BulletList, TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Fragment, type Node as Doc } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { isInTable, selectedRect } from '@tiptap/pm/tables'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ySyncPluginKey } from '@tiptap/y-tiptap'
import StarterKit from '@tiptap/starter-kit'
import { noteMath } from '@/lib/domain/note-math'
import { plain, tagSpans } from '@/lib/domain/notes'
import { LineReminders } from './line-reminders'

export const COLORS = [
  { id: 'roxo', label: 'Roxo' },
  { id: 'rosa', label: 'Rosa' },
  { id: 'laranja', label: 'Laranja' },
  { id: 'menta', label: 'Menta' },
  { id: 'azul', label: 'Azul' },
] as const

// ── Estilos do parágrafo ──
export type StyleId = 'titulo' | 'cabecalho' | 'subtitulo' | 'corpo' | 'fixo' | 'marcadores' | 'travessoes' | 'numerada' | 'checklist' | 'citacao'

const LEVEL: Partial<Record<StyleId, 1 | 2 | 3>> = { titulo: 1, cabecalho: 2, subtitulo: 3 }

// a primeira linha é o título da nota, mesmo sem formato nenhum
export const onTitleLine = (e: Editor) => {
  const { $from } = e.state.selection
  return $from.depth === 1 && $from.index(0) === 0 && e.isActive('paragraph')
}

export function currentStyle(e: Editor): StyleId {
  if (e.isActive('taskList')) return 'checklist'
  if (e.isActive('bulletList')) return e.getAttributes('bulletList').dash ? 'travessoes' : 'marcadores'
  if (e.isActive('orderedList')) return 'numerada'
  if (e.isActive('codeBlock')) return 'fixo'
  if (e.isActive('blockquote')) return 'citacao'
  if (e.isActive('heading')) return e.isActive('heading', { level: 1 }) ? 'titulo' : e.isActive('heading', { level: 2 }) ? 'cabecalho' : 'subtitulo'
  return onTitleLine(e) ? 'titulo' : 'corpo'
}

export function setStyle(e: Editor, style: StyleId): boolean {
  const chain = () => e.chain().focus()
  const now = currentStyle(e)
  const level = LEVEL[style]
  if (level) return now === style ? true : chain().clearNodes().setHeading({ level }).run()
  if (style === 'corpo') return chain().clearNodes().run()
  if (style === 'fixo') return now === style ? chain().clearNodes().run() : chain().clearNodes().setCodeBlock().run()
  if (style === 'citacao') return chain().toggleBlockquote().run()
  if (style === 'checklist') return chain().toggleTaskList().run()
  if (style === 'numerada') return chain().toggleOrderedList().run()
  const dash = style === 'travessoes' ? true : null
  if (now === 'marcadores' || now === 'travessoes') return now === style ? chain().toggleBulletList().run() : chain().updateAttributes('bulletList', { dash }).run()
  return chain().toggleBulletList().updateAttributes('bulletList', { dash }).run()
}

export function indent(e: Editor, more: boolean): boolean {
  const item = e.isActive('taskItem') ? 'taskItem' : 'listItem'
  return more ? e.chain().focus().sinkListItem(item).run() : e.chain().focus().liftListItem(item).run()
}

const Bullets = BulletList.extend({
  addAttributes() {
    // null e não false: um atributo a mais nas listas antigas faria o Yjs regravar cada uma
    return { dash: { default: null, parseHTML: (el: HTMLElement) => (el.dataset.traco === '1' ? true : null), renderHTML: (a) => (a.dash ? { 'data-traco': '1' } : {}) } }
  },
  addInputRules() {
    return [
      wrappingInputRule({ find: /^\s*([*+•])\s$/, type: this.type, getAttributes: { dash: null }, joinPredicate: (_, node) => !node.attrs.dash }),
      wrappingInputRule({ find: /^\s*(-)\s$/, type: this.type, getAttributes: { dash: true }, joinPredicate: (_, node) => !!node.attrs.dash }),
    ]
  },
})

// a cor vai pelo nome, e o tema decide o tom: a mesma nota fica legível no claro e no escuro
const Marker = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: 'laranja',
        parseHTML: (el: HTMLElement) => COLORS.find((c) => c.id === el.dataset.cor)?.id ?? 'laranja',
        renderHTML: (a) => ({ 'data-cor': a.color }),
      },
    }
  },
})

// ── Tabela ──
// Return desce uma linha (e cria outra na última), como no Mac.
function moveRow(e: Editor, by: 1 | -1): boolean {
  const { $from } = e.state.selection
  // dentro de lista ou de outro bloco na célula, o Return é o de sempre
  if (!isInTable(e.state) || !/^table(Cell|Header)$/.test($from.node(-1)?.type.name ?? '')) return false
  const at = selectedRect(e.state)
  const row = at.top + by
  if (row < 0) return true
  if (row >= at.map.height) return e.commands.addRowAfter() && moveRow(e, by)
  const cell = at.tableStart + at.map.map[row * at.map.width + at.left]
  e.view.dispatch(e.state.tr.setSelection(TextSelection.near(e.state.doc.resolve(cell + 1))).scrollIntoView())
  return true
}

// "Converter em Texto": cada linha da tabela vira um parágrafo, com as células separadas por tabulação.
export function tableToText(e: Editor): boolean {
  if (!isInTable(e.state)) return false
  const { table, tableStart } = selectedRect(e.state)
  const { schema } = e.state
  const lines: Doc[] = []
  table.forEach((row) => {
    let line = Fragment.empty
    row.forEach((cell, _, i) => {
      if (i > 0) line = line.addToEnd(schema.text('\t'))
      let first = true
      cell.descendants((n) => {
        if (!n.isTextblock) return true
        if (!first && n.content.size > 0) line = line.addToEnd(schema.text(' '))
        first = false
        line = line.append(n.content)
        return false
      })
    })
    lines.push(schema.nodes.paragraph.create(null, line))
  })
  const from = tableStart - 1
  const tr = e.state.tr.replaceWith(from, from + table.nodeSize, lines)
  e.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1))))
  e.view.focus()
  return true
}

// ── Checklist ──
export const hasChecks = (doc: Doc) => {
  let yes = false
  doc.descendants((n) => {
    if (n.type.name === 'taskItem') yes = true
    return !yes
  })
  return yes
}

function eachCheck(doc: Doc, f: (item: Doc, pos: number) => void) {
  doc.descendants((n, pos) => {
    if (n.type.name === 'taskItem') f(n, pos)
  })
}

export function checkAll(tr: Transaction, checked: boolean): Transaction {
  eachCheck(tr.doc, (n, pos) => {
    if (n.attrs.checked !== checked) tr.setNodeMarkup(pos, undefined, { ...n.attrs, checked })
  })
  return tr
}

// listas de dentro primeiro (começam depois): trocar a ordem não muda o tamanho, e as posições continuam valendo
function lists(doc: Doc): number[] {
  const out: number[] = []
  doc.descendants((n, pos) => {
    if (n.type.name === 'taskList') out.unshift(pos)
  })
  return out
}

export function checkedToEnd(tr: Transaction): Transaction {
  for (const pos of lists(tr.doc)) {
    const list = tr.doc.nodeAt(pos)!
    const items = Array.from({ length: list.childCount }, (_, i) => list.child(i))
    const sorted = [...items.filter((i) => !i.attrs.checked), ...items.filter((i) => i.attrs.checked)]
    if (sorted.some((n, i) => n !== items[i])) tr.replaceWith(pos + 1, pos + 1 + list.content.size, sorted)
  }
  return tr
}

// O que ainda está por fazer dentro de um item marcado sobe para o lugar dele, em vez de sumir junto.
function pending(list: Doc): Doc[] {
  const out: Doc[] = []
  list.forEach((item) => {
    if (!item.attrs.checked) return void out.push(withoutChecked(item))
    item.descendants((n) => {
      if (n.type !== list.type) return true
      out.push(...pending(n))
      return false
    })
  })
  return out
}

// o mesmo bloco, com as checklists de dentro já limpas (também as que estão em marcadores, citação ou tabela)
function withoutChecked(block: Doc): Doc {
  if (block.isTextblock || block.isLeaf) return block
  const inside: Doc[] = []
  block.forEach((n) => {
    if (n.type.name !== 'taskList') return void inside.push(withoutChecked(n))
    const kept = pending(n)
    if (kept.length > 0) inside.push(n.copy(Fragment.from(kept)))
  })
  return block.copy(Fragment.from(inside.length > 0 ? inside : block.type.schema.nodes.paragraph.create()))
}

export function removeChecked(tr: Transaction): Transaction {
  // só as listas de fora: as de dentro vão junto na conta de cima
  const outer: number[] = []
  tr.doc.descendants((n, pos) => {
    if (n.type.name !== 'taskList') return true
    outer.unshift(pos)
    return false
  })
  for (const pos of outer) {
    const list = tr.doc.nodeAt(pos)!
    const keep = Fragment.from(pending(list))
    if (keep.eq(list.content)) continue
    if (keep.childCount > 0) tr.replaceWith(pos + 1, pos + 1 + list.content.size, keep)
    else if (tr.doc.resolve(pos).parent.childCount > 1) tr.delete(pos, pos + list.nodeSize)
    else tr.replaceWith(pos, pos + list.nodeSize, tr.doc.type.schema.nodes.paragraph.create())
  }
  return tr
}

function toggleCheck(e: Editor): boolean {
  const { $from } = e.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d)
    if (n.type.name !== 'taskItem') continue
    e.view.dispatch(e.state.tr.setNodeMarkup($from.before(d), undefined, { ...n.attrs, checked: !n.attrs.checked }))
    return true
  }
  return false
}

// ── Enfeites que não fazem parte do texto: contas, nomes, etiquetas e busca ──
const looksKey = new PluginKey<{ query: string; set: DecorationSet }>('notaEnfeites')

function decorate(doc: Doc, query: string): DecorationSet {
  const out: Decoration[] = []
  const blocks: { text: string; start: number; code: boolean }[] = []
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    // cada quebra de linha conta como um caractere, para as posições baterem
    blocks.push({ text: n.textBetween(0, n.content.size, undefined, '\n'), start: pos + 1, code: n.type.name === 'codeBlock' })
    return false
  })

  // a conta é por linha escrita, inclusive as separadas por Shift+Enter
  const lines: { text: string; start: number }[] = []
  for (const b of blocks) {
    let from = 0
    for (const text of b.text.split('\n')) {
      lines.push({ text, start: b.start + from })
      from += text.length + 1
    }
    if (!b.code) for (const [x, y] of tagSpans(b.text)) out.push(Decoration.inline(b.start + x, b.start + y, { class: 'nota-etiqueta' }))
  }
  noteMath(lines.map((l) => l.text)).forEach((m, i) => {
    const { text, start } = lines[i]
    for (const [x, y] of m.names) out.push(Decoration.inline(start + x, start + y, { class: 'nota-nome' }))
    if (m.result === null) return
    const { result } = m
    out.push(
      Decoration.widget(
        start + text.length,
        (view) => {
          const el = document.createElement('button')
          el.type = 'button'
          el.tabIndex = -1
          el.className = 'nota-resultado'
          el.contentEditable = 'false'
          el.textContent = result
          el.title = 'Escrever o resultado (Tab)'
          el.addEventListener('mousedown', (ev) => ev.preventDefault())
          el.addEventListener('click', () => view.editable && acceptMath(view.state, view.dispatch, view.posAtDOM(el, 0)))
          return el
        },
        { side: 1, key: `conta:${result}`, result },
      ),
    )
  })

  const q = plain(query)
  if (q)
    for (const b of blocks) {
      const text = plain(b.text)
      for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + q.length)) out.push(Decoration.inline(b.start + at, b.start + at + q.length, { class: 'nota-achado' }))
    }
  return DecorationSet.create(doc, out)
}

function acceptMath(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, at: number): boolean {
  const hit = looksKey.getState(state)?.set.find(at, at, (spec) => typeof spec.result === 'string')[0]
  if (!hit) return false
  const before = state.doc.textBetween(Math.max(0, hit.from - 1), hit.from)
  dispatch?.(state.tr.insertText(`${/\s/.test(before) ? '' : ' '}${hit.spec.result as string}`, hit.from))
  return true
}

const Looks = Extension.create({
  name: 'notaEnfeites',
  // antes da tabela e das listas: o Tab aceita o resultado quando há um no cursor
  priority: 1100,
  addKeyboardShortcuts() {
    return { Tab: ({ editor: e }) => e.state.selection.empty && acceptMath(e.state, e.view.dispatch, e.state.selection.head) }
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: looksKey,
        state: {
          init: (_, s) => ({ query: '', set: decorate(s.doc, '') }),
          apply: (tr, old) => {
            const query = (tr.getMeta(looksKey) as string | undefined) ?? old.query
            return tr.docChanged || query !== old.query ? { query, set: decorate(tr.doc, query) } : old
          },
        },
        props: { decorations: (s) => looksKey.getState(s)?.set },
      }),
    ]
  },
})

export function highlightSearch(e: Editor, query: string) {
  if (!e.isDestroyed && looksKey.getState(e.state)?.query !== query) e.view.dispatch(e.state.tr.setMeta(looksKey, query).setMeta('addToHistory', false))
}

// ── Seções que recolhem ──
const foldKey = new PluginKey('notaSecoes')

interface Hidden {
  node: Doc
  from: number
  to: number
  // posição do título que esconde este bloco
  by: number
}

// O que fica escondido: do título recolhido até o próximo do mesmo nível ou maior. O título da nota não recolhe.
function hiddenBlocks(doc: Doc): Hidden[] {
  const out: Hidden[] = []
  let hiding = 0
  let by = 0
  doc.forEach((node, from, i) => {
    const level = node.type.name === 'heading' ? (node.attrs.level as number) : 0
    if (level && level <= hiding) hiding = 0
    if (hiding) out.push({ node, from, to: from + node.nodeSize, by })
    else if (level && i > 0 && node.attrs.folded) {
      hiding = level
      by = from
    }
  })
  return out
}
export const foldedRanges = (doc: Doc): [number, number][] => hiddenBlocks(doc).map((h) => [h.from, h.to])

// Onde pôr o cursor ao abrir a nota: se o lugar guardado está recolhido, no fim do título dele.
export function visibleSpot(doc: Doc, pos: number): number {
  const h = hiddenBlocks(doc).find((x) => pos > x.from && pos < x.to)
  return h ? h.by + doc.nodeAt(h.by)!.nodeSize - 1 : pos
}

// Abre as seções que esconderiam o que a pessoa acabou de escrever, colar ou juntar (ou onde ela pôs o cursor).
// `before`: a nota antes da mudança; o que já estava escondido e não mudou continua escondido.
export function openTouched(tr: Transaction, before: Doc): boolean {
  const known = new Set(hiddenBlocks(before).map((h) => h.node))
  let changed = false
  for (;;) {
    const { head, empty } = tr.selection
    const hit = hiddenBlocks(tr.doc).find((h) => !known.has(h.node) || (empty && head > h.from && head < h.to))
    if (!hit) return changed
    tr.setNodeMarkup(hit.by, undefined, { ...tr.doc.nodeAt(hit.by)!.attrs, folded: null })
    changed = true
  }
}

const Sections = Extension.create({
  name: 'notaSecoes',
  priority: 1050,
  addGlobalAttributes() {
    return [{ types: ['heading'], attributes: { folded: { default: null, keepOnSplit: false, parseHTML: () => null, renderHTML: (a) => (a.folded ? { 'data-recolhido': '1' } : {}) } } }]
  },
  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        key: foldKey,
        appendTransaction(trs, old, state) {
          // recolher de propósito, o que veio de outro aparelho e o que o app faz sozinho ao abrir a nota não contam
          const mine = trs.some((t) => (t.docChanged || t.selectionSet) && !t.getMeta(foldKey) && t.getMeta('addToHistory') !== false && !(t.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined)?.isChangeOrigin)
          if (!mine) return null
          const tr = state.tr
          return openTouched(tr, old.doc) ? tr : null
        },
        props: {
          decorations(state) {
            const out: Decoration[] = foldedRanges(state.doc).map(([a, b]) => Decoration.node(a, b, { class: 'nota-escondido' }))
            state.doc.forEach((n, pos, i) => {
              // título vazio não tem o que recolher, mas o recolhido que ficou vazio precisa da seta para abrir
              if (i === 0 || n.type.name !== 'heading' || (n.content.size === 0 && !n.attrs.folded)) return
              const folded = !!n.attrs.folded
              out.push(
                Decoration.widget(
                  pos + 1,
                  (view, getPos) => {
                    const el = document.createElement('button')
                    el.type = 'button'
                    el.tabIndex = -1
                    el.className = 'nota-seta'
                    el.contentEditable = 'false'
                    el.setAttribute('aria-label', folded ? 'Expandir seção' : 'Contrair seção')
                    el.setAttribute('aria-expanded', String(!folded))
                    el.addEventListener('mousedown', (ev) => ev.preventDefault())
                    el.addEventListener('click', () => {
                      const at = getPos()
                      if (at === undefined || !editor.isEditable) return
                      const $at = view.state.doc.resolve(at)
                      const tr = view.state.tr.setNodeMarkup($at.before(), undefined, { ...$at.parent.attrs, folded: folded ? null : true }).setMeta(foldKey, true)
                      // o cursor não fica preso no que vai sumir: volta para o título
                      const { from, to } = tr.selection
                      if (foldedRanges(tr.doc).some(([a, b]) => from < b && to > a)) tr.setSelection(TextSelection.create(tr.doc, $at.end()))
                      view.dispatch(tr)
                    })
                    return el
                  },
                  { side: -1, key: `seta:${folded}`, ignoreSelection: true },
                ),
              )
            })
            return DecorationSet.create(state.doc, out)
          },
        },
      }),
    ]
  },
})

// ── Link ──
// "mercado.com" vira https; javascript: e companhia não entram
export function safeUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(s)) return `mailto:${s}`
  const known = /^(https?|mailto|tel):/i.test(s)
  // outro começo com dois pontos só vale se for uma porta: site.com:3000
  if (!known && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return null
  try {
    const url = new URL(known ? s : `https://${s}`)
    return known || url.hostname.includes('.') || url.hostname === 'localhost' ? url.href : null
  } catch {
    return null
  }
}

// ── Atalhos do Notas (⌘ vira Ctrl) ──
export const KEYS: Partial<Record<StyleId | 'tabela' | 'link' | 'destaque' | 'lembrete', string>> = {
  titulo: 'Ctrl+Shift+T',
  cabecalho: 'Ctrl+Shift+H',
  subtitulo: 'Ctrl+Shift+J',
  corpo: 'Ctrl+Shift+B',
  fixo: 'Ctrl+Shift+M',
  marcadores: 'Ctrl+Shift+7',
  travessoes: 'Ctrl+Shift+8',
  numerada: 'Ctrl+Shift+9',
  checklist: 'Ctrl+Shift+L',
  citacao: "Ctrl+'",
  tabela: 'Ctrl+Alt+T',
  link: 'Ctrl+K',
  destaque: 'Ctrl+Shift+E',
  lembrete: 'Ctrl+Alt+R',
}

// Sem seleção, tabela vazia de 2 x 2. Com texto selecionado, como no Mac, ele vira a tabela: um parágrafo por linha,
// e as tabulações separam as colunas.
export function insertTable(e: Editor): boolean {
  const { state } = e
  const { selection, schema } = state
  const { $from, $to } = selection
  // parágrafo escolhido inteiro (Ctrl+clique): o fim da seleção já aponta para o bloco seguinte
  const [a, b] = [$from.index(0), $to.index(0) - ($to.depth === 0 ? 1 : 0)]
  const picked: Doc[] = []
  if (!selection.empty && a > 0) for (let i = a; i <= b; i++) picked.push(state.doc.child(i))
  if (picked.length === 0 || picked.some((n) => !['paragraph', 'heading'].includes(n.type.name)))
    // o que está selecionado não pode sumir: a tabela entra depois
    return e.chain().focus().setTextSelection(selection.to).insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run()

  const rows = picked.map((n) => {
    const cells: Fragment[] = []
    let from = 0
    const text = n.textBetween(0, n.content.size, undefined, '\ufffc')
    for (const part of text.split('\t')) {
      cells.push(n.content.cut(from, from + part.length))
      from += part.length + 1
    }
    return cells
  })
  const wide = Math.max(2, ...rows.map((r) => r.length))
  const { table, tableRow, tableCell, paragraph } = schema.nodes
  const node = table.create(null, rows.map((r) => tableRow.create(null, Array.from({ length: wide }, (_, i) => tableCell.create(null, paragraph.create(null, r[i] ?? null))))))
  const start = $from.depth === 0 ? $from.pos : $from.before(1)
  const tr = state.tr.replaceWith(start, $to.depth === 0 ? $to.pos : $to.after(1), node)
  e.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1))).scrollIntoView())
  e.view.focus()
  return true
}

// o que o editor pede para a tela abrir
export interface NoteAsks {
  onLink: () => void
  onRemind: () => void
  // tocou na etiqueta de um lembrete
  onReminder: (id: string) => void
}

const Shortcuts = Extension.create<Pick<NoteAsks, 'onLink' | 'onRemind'>>({
  name: 'notaAtalhos',
  priority: 1000,
  addOptions: () => ({ onLink: () => undefined, onRemind: () => undefined }),
  addKeyboardShortcuts() {
    const e = this.editor
    const style = (s: StyleId) => () => {
      setStyle(e, s)
      return true
    }
    return {
      'Mod-Shift-t': style('titulo'),
      'Mod-Shift-h': style('cabecalho'),
      'Mod-Shift-j': style('subtitulo'),
      'Mod-Shift-b': style('corpo'),
      'Mod-Shift-m': style('fixo'),
      'Mod-Shift-7': style('marcadores'),
      'Mod-Shift-8': style('travessoes'),
      'Mod-Shift-9': style('numerada'),
      'Mod-Shift-l': style('checklist'),
      "Mod-'": style('citacao'),
      'Mod-Shift-u': () => toggleCheck(e),
      'Mod-Shift-x': () => e.commands.toggleStrike(),
      'Mod-Shift-e': () => e.commands.toggleHighlight({ color: 'laranja' }),
      'Mod-Alt-t': () => insertTable(e),
      'Mod-]': () => indent(e, true),
      'Mod-[': () => indent(e, false),
      'Mod-k': () => {
        this.options.onLink()
        return true
      },
      'Mod-Alt-r': () => {
        this.options.onRemind()
        return true
      },
      Enter: () => moveRow(e, 1),
      'Shift-Enter': () => moveRow(e, -1),
      'Alt-Enter': () => isInTable(e.state) && e.commands.splitBlock(),
    }
  },
})

export function noteExtensions({ onLink, onRemind, onReminder }: NoteAsks) {
  return [
    // o desfazer é o do Yjs: só desfaz o que foi escrito neste aparelho
    StarterKit.configure({ undoRedo: false, bulletList: false, heading: { levels: [1, 2, 3] }, link: { HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } } }),
    Bullets,
    TaskList,
    TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node, checked) => `${checked ? 'Feito' : 'A fazer'}: ${node.textContent || 'item vazio'}` } }),
    Marker,
    TableKit.configure({ table: { resizable: false, cellMinWidth: 80 } }),
    Looks,
    Sections,
    LineReminders.configure({ onOpen: onReminder }),
    Shortcuts.configure({ onLink, onRemind }),
  ]
}
