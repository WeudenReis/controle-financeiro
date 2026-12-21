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
