// A nota para fora do app: texto puro (copiar, compartilhar) e folha de impressão (ou PDF).
import type { Node as Doc } from '@tiptap/pm/model'

export function noteAsText(doc: Doc): string {
  const out: string[] = []
  const line = (n: Doc) => n.textBetween(0, n.content.size, undefined, '\n')
  const walk = (parent: Doc, pad: string) => {
    parent.forEach((n, _, i) => {
      const name = n.type.name
      if (n.isTextblock) out.push(pad + line(n))
      else if (name === 'horizontalRule') out.push('---')
      else if (name === 'table') n.forEach((row) => {
        const cells: string[] = []
        row.forEach((c) => cells.push(c.textBetween(0, c.content.size, ' ', ' ')))
        out.push(pad + cells.join('\t'))
      })
      else if (name === 'listItem' || name === 'taskItem') {
        const lead = name === 'taskItem' ? (n.attrs.checked ? '☑ ' : '☐ ') : parent.type.name === 'orderedList' ? `${((parent.attrs.start as number) ?? 1) + i}. ` : parent.attrs.dash ? '- ' : '• '
        const at = out.length
        walk(n, `${pad}  `)
        if (out.length > at) out[at] = pad + lead + out[at].slice(pad.length + 2)
      } else walk(n, pad)
    })
  }
  walk(doc, '')
  return out.join('\n').trim()
}

const PAGE = `
  body { font: 11pt/1.45 -apple-system, system-ui, sans-serif; color: #222; margin: 0; }
  h1, body > p:first-child { font-size: 18pt; font-weight: 700; line-height: 1.2; margin: 0 0 8pt; }
  h2 { font-size: 14pt; margin: 10pt 0 2pt; } h3 { font-size: 11pt; margin: 8pt 0 0; }
  p { margin: 0; min-height: 1.45em; } ul, ol { margin: 0; padding-left: 18pt; }
  ul[data-traco] { list-style: '- '; }
  ul[data-type=taskList] { list-style: none; padding: 0; } ul[data-type=taskList] ul { padding-left: 18pt; }
  li[data-checked] { display: flex; gap: 6pt; } li[data-checked] span { display: none; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0; } td, th { border: 1px solid #bbb; padding: 3pt 5pt; text-align: left; font-weight: inherit; vertical-align: top; }
  blockquote { margin: 4pt 0; padding-left: 10pt; border-left: 3pt solid #fdb92a; }
  pre, code { font-family: ui-monospace, monospace; font-size: 10pt; } pre { background: #f2f2f2; padding: 6pt 8pt; white-space: pre-wrap; }
  mark { background: #ffe6c9; } a { color: inherit; }
`

// Imprime só a nota, em um quadro à parte (a tela do app tem rolagem própria e sairia cortada).
export function printNote(html: string, title: string) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const win = frame.contentWindow
  const doc = frame.contentDocument
  if (!win || !doc) return frame.remove()
  doc.title = title
  const style = doc.createElement('style')
  style.textContent = PAGE
  doc.head.appendChild(style)
  doc.body.innerHTML = html // vem do próprio editor, que só conhece os formatos dele
  const old = document.title
  document.title = title // é o nome sugerido para o PDF
  win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 0))
  win.focus()
  win.print()
  document.title = old
}
