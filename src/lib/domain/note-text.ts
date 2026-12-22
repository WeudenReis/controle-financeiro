// Texto puro de uma nota (documento Yjs do editor): título, prévia e corpo para a lista e a busca.
import * as Y from 'yjs'

// nome do fragmento usado pelo editor (padrão da extensão Collaboration)
export const NOTE_FIELD = 'default'

const TITLE_MAX = 120
const PREVIEW_MAX = 160
const BODY_MAX = 100_000

// Cada bloco de texto (parágrafo, título, item) vira uma linha.
function linesOf(node: Y.XmlFragment | Y.XmlElement, out: string[]): void {
  let line: string | null = null
  for (const child of node.toArray()) {
    if (child instanceof Y.XmlText) {
      line = (line ?? '') + (child.toDelta() as Array<{ insert: unknown }>).map((d) => (typeof d.insert === 'string' ? d.insert : '')).join('')
    } else if (child instanceof Y.XmlElement) {
      if (child.nodeName === 'hardBreak') line = (line ?? '') + ' '
      else linesOf(child, out)
    }
  }
  if (line !== null) out.push(line)
}

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max).trimEnd() : s)

export function noteText(doc: Y.Doc): { title: string; preview: string; body: string } {
  const lines: string[] = []
  linesOf(doc.getXmlFragment(NOTE_FIELD), lines)
  // o Postgres não aceita o caractere nulo em texto (vem em colagem de PDF)
  const full = lines.map((l) => l.replace(/[\s\u0000]+/g, ' ').trim()).filter(Boolean)
  return { title: cut(full[0] ?? '', TITLE_MAX), preview: cut(full.slice(1).join(' '), PREVIEW_MAX), body: full.join('\n').slice(0, BODY_MAX) }
}

// ── Lembretes presos a uma linha ──
// atributo do parágrafo (ou título) com o id do lembrete
export const LINE_MARK = 'lembrete'

export interface MarkedLine {
  text: string
  // null = a linha não é item de checklist
  checked: boolean | null
}

function walkMarked(node: Y.XmlFragment | Y.XmlElement, item: Y.XmlElement | null, seen: (id: string, line: Y.XmlElement, item: Y.XmlElement | null) => void): void {
  for (const child of node.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue
    const id = child.getAttribute(LINE_MARK) as unknown
    if (typeof id === 'string') seen(id, child, item)
    walkMarked(child, child.nodeName === 'taskItem' ? child : item, seen)
  }
}
const isChecked = (item: Y.XmlElement) => String(item.getAttribute('checked') as unknown) === 'true'

// A linha copiada leva o id junto: vale a primeira.
export function markedLines(doc: Y.Doc): Map<string, MarkedLine> {
  const out = new Map<string, MarkedLine>()
  walkMarked(doc.getXmlFragment(NOTE_FIELD), null, (id, line, item) => {
    if (out.has(id)) return
    const lines: string[] = []
    linesOf(line, lines)
    out.set(id, { text: lines.join(' ').replace(/[\s\u0000]+/g, ' ').trim(), checked: item ? isChecked(item) : null })
  })
  return out
}

// Marca (ou desmarca) o item da checklist em que o lembrete está. false = não havia o que mudar.
export function setMarked(doc: Y.Doc, id: string, checked: boolean): boolean {
  let hit: Y.XmlElement | null = null
  walkMarked(doc.getXmlFragment(NOTE_FIELD), null, (other, _, item) => {
    if (other === id && item && !hit) hit = item
  })
  const item = hit as Y.XmlElement | null
  if (!item || isChecked(item) === checked) return false
  // o editor guarda verdadeiro ou falso, e não texto
  item.setAttribute('checked', checked as unknown as string)
  return true
}
