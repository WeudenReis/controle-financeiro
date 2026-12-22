import { getSchema } from '@tiptap/core'
import type { Node as Doc } from '@tiptap/pm/model'
import type { Editor } from '@tiptap/core'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { checkAll, checkedToEnd, foldedRanges, hasChecks, insertTable, noteExtensions, openTouched, removeChecked, safeUrl, tableToText, visibleSpot } from './formats'
import { keepMarks } from './line-reminders'
import { noteAsText } from './share'

const schema = getSchema(noteExtensions({ onLink: () => undefined, onRemind: () => undefined, onReminder: () => undefined }))
type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; text?: string }
const p = (text = ''): Json => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) })
const h = (level: number, text: string, folded: true | null = null): Json => ({ type: 'heading', attrs: { level, folded }, content: [{ type: 'text', text }] })
const task = (text: string, checked: boolean, ...inside: Json[]): Json => ({ type: 'taskItem', attrs: { checked }, content: [p(text), ...inside] })
const tasks = (...content: Json[]): Json => ({ type: 'taskList', content })
const doc = (...content: Json[]) => {
  const d = schema.nodeFromJSON({ type: 'doc', content })
  d.check()
  return d
}
const after = (d: Doc, f: (tr: EditorState['tr']) => EditorState['tr']) => {
  const out = f(EditorState.create({ doc: d }).tr).doc
  out.check()
  return noteAsText(out)
}

describe('texto da nota para fora do app', () => {
  it('listas, tarefas e tabela em texto puro', () => {
    const cell = (text: string): Json => ({ type: 'tableCell', content: [p(text)] })
    const d = doc(
      p('Mercado'),
      tasks(task('Arroz', true), task('Feijão', false, tasks(task('Preto', false)))),
      { type: 'bulletList', attrs: { dash: true }, content: [{ type: 'listItem', content: [p('com traço')] }] },
      { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p('três')] }, { type: 'listItem', content: [p('quatro')] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [cell('Nome'), cell('Valor')] }, { type: 'tableRow', content: [cell('Bia'), cell('10')] }] },
    )
    expect(noteAsText(d)).toBe('Mercado\n☑ Arroz\n☐ Feijão\n  ☐ Preto\n- com traço\n3. três\n4. quatro\nNome\tValor\nBia\t10')
  })
})

describe('checklist', () => {
  const list = doc(p('Lista'), tasks(task('a', true), task('b', false, tasks(task('b1', true), task('b2', false))), task('c', true), task('d', false)))
  it('marca e desmarca todas', () => {
    expect(after(list, (tr) => checkAll(tr, true))).toBe('Lista\n☑ a\n☑ b\n  ☑ b1\n  ☑ b2\n☑ c\n☑ d')
    expect(after(list, (tr) => checkAll(tr, false))).not.toContain('☑')
  })
  it('leva as marcadas para o fim, em cada nível', () => {
    expect(after(list, checkedToEnd)).toBe('Lista\n☐ b\n  ☐ b2\n  ☑ b1\n☐ d\n☑ a\n☑ c')
  })
  it('apaga só as marcadas', () => {
    expect(after(list, removeChecked)).toBe('Lista\n☐ b\n  ☐ b2\n☐ d')
  })
  it('lista inteira marcada some, e a nota continua válida', () => {
    expect(after(doc(p('Lista'), tasks(task('a', true)), p('fim')), removeChecked)).toBe('Lista\nfim')
    expect(after(doc(tasks(task('a', true))), removeChecked)).toBe('')
    expect(after(doc(p('x'), tasks(task('a', false, tasks(task('a1', true))))), removeChecked)).toBe('x\n☐ a')
  })
  it('o que falta fazer dentro de um item marcado sobe, não some junto', () => {
    const d = doc(p('x'), tasks(task('pai feito', true, tasks(task('filho por fazer', false, tasks(task('neto feito', true))), task('filho feito', true))), task('outro', false)))
    expect(after(d, removeChecked)).toBe('x\n☐ filho por fazer\n☐ outro')
  })
  it('alcança checklist dentro de marcadores', () => {
    const bullets = (...c: Json[]): Json => ({ type: 'bulletList', content: [{ type: 'listItem', content: [p('m'), ...c] }] })
    expect(after(doc(p('x'), tasks(task('a', false, bullets(tasks(task('feito', true)))))), removeChecked)).toBe('x\n☐ a\n  • m')
    expect(after(doc(p('x'), tasks(task('a', true, bullets(tasks(task('falta', false), task('feito', true)))))), removeChecked)).toBe('x\n☐ falta')
  })
  it('sabe se há checklist', () => {
    expect(hasChecks(list)).toBe(true)
    expect(hasChecks(doc(p('nada')))).toBe(false)
  })
})

describe('seções recolhidas', () => {
  const hidden = (d: Doc) => foldedRanges(d).map(([a, b]) => d.textBetween(a, b))
  it('esconde até o próximo título do mesmo nível ou maior', () => {
    expect(hidden(doc(p('Nota'), h(2, 'A', true), p('a1'), h(3, 'A2'), p('a3'), h(2, 'B'), p('b1')))).toEqual(['a1', 'A2', 'a3'])
  })
  const note = () => doc(p('Nota'), h(2, 'A', true), p('a1'), h(2, 'B'), p('b1'))
  const spot = (d: Doc, text: string) => {
    let at = -1
    d.descendants((n, pos) => void (n.isText && n.text === text && (at = pos)))
    return at
  }
  const edit = (d: Doc, f: (tr: EditorState['tr']) => EditorState['tr']) => {
    const tr = f(EditorState.create({ doc: d }).tr)
    openTouched(tr, d)
    return hidden(tr.doc)
  }
  it('juntar, mudar o estilo, colar ou inserir não deixa nada novo escondido', () => {
    const d = note()
    expect(hidden(d)).toEqual(['a1'])
    // Backspace no começo de B
    expect(edit(d, (tr) => tr.join(spot(d, 'B') - 1))).toEqual([])
    // B vira corpo
    expect(edit(d, (tr) => tr.setBlockType(spot(d, 'B'), spot(d, 'B'), schema.nodes.paragraph))).toEqual([])
    // parágrafo ou tabela logo abaixo do título recolhido
    expect(edit(d, (tr) => tr.insert(spot(d, 'A') + 2, schema.nodes.paragraph.create()))).toEqual([])
  })
  it('mexer fora da seção não abre', () => {
    const d = note()
    expect(edit(d, (tr) => tr.insertText('!', spot(d, 'b1')))).toEqual(['a1'])
    expect(edit(d, (tr) => tr.insertText('!', spot(d, 'A')))).toEqual(['a1'])
  })
  it('cursor dentro do que está escondido abre a seção', () => {
    const d = note()
    expect(edit(d, (tr) => tr.setSelection(TextSelection.create(tr.doc, spot(d, 'a1') + 1)))).toEqual([])
  })
  it('seção dentro de seção: abre as duas', () => {
    const d = doc(p('Nota'), h(2, 'A', true), h(3, 'A2', true), p('x'))
    expect(edit(d, (tr) => tr.insertText('!', spot(d, 'x')))).toEqual([])
  })
  it('cursor guardado em trecho recolhido vai para o fim do título', () => {
    const d = note()
    expect(visibleSpot(d, spot(d, 'a1') + 1)).toBe(spot(d, 'A') + 1)
    expect(visibleSpot(d, spot(d, 'b1') + 1)).toBe(spot(d, 'b1') + 1)
  })
  it('o título da nota não recolhe', () => {
    expect(hidden(doc(h(1, 'Nota', true), p('texto')))).toEqual([])
  })
})

describe('tabela', () => {
  // o bastante de um editor para estas duas funções
  const editor = (d: Doc, from: number, to = from) => {
    const e = {
      state: EditorState.create({ doc: d, selection: TextSelection.create(d, from, to) }),
      view: { dispatch: (tr: EditorState['tr']) => void (e.state = e.state.apply(tr)), focus: () => undefined },
    }
    return e
  }
  it('o texto selecionado vira a tabela', () => {
    const d = doc(p('Nota'), p('Bia\tBolo'), p('Caio'), p('fim'))
    const e = editor(d, 8, 18)
    expect(insertTable(e as unknown as Editor)).toBe(true)
    e.state.doc.check()
    expect(noteAsText(e.state.doc)).toBe('Nota\nBia\tBolo\nCaio\t\nfim')
    expect(e.state.doc.child(1).type.name).toBe('table')
  })
  it('parágrafo escolhido inteiro não duplica o vizinho', () => {
    for (const [text, out] of [['meio', 'Nota\nmeio\t\nfim'], ['fim', 'Nota\nmeio\nfim']] as const) {
      const d = doc(p('Nota'), p('meio'), p('fim'))
      const e = editor(d, 1)
      e.state = e.state.apply(e.state.tr.setSelection(NodeSelection.create(d, text === 'meio' ? 6 : 12)))
      insertTable(e as unknown as Editor)
      e.state.doc.check()
      expect(noteAsText(e.state.doc)).toBe(out)
      expect(e.state.doc.childCount).toBe(3)
    }
  })
  it('converter em texto guarda link e negrito', () => {
    const bold = { type: 'text', text: 'forte', marks: [{ type: 'bold' }] } as unknown as Json
    const d = doc(p('Nota'), { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [bold] }, p('dois')] }, { type: 'tableCell', content: [p('b')] }] }] })
    const e = editor(d, 11)
    expect(tableToText(e as unknown as Editor)).toBe(true)
    e.state.doc.check()
    expect(noteAsText(e.state.doc)).toBe('Nota\nforte dois\tb')
    expect(e.state.doc.child(1).firstChild!.marks[0].type.name).toBe('bold')
  })
})

describe('endereço de link', () => {
  it('completa e aceita os de sempre', () => {
    expect(safeUrl('mercado.com.br')).toBe('https://mercado.com.br/')
    expect(safeUrl('localhost:3000/x')).toBe('https://localhost:3000/x')
    expect(safeUrl('eu@mercado.com')).toBe('mailto:eu@mercado.com')
    expect(safeUrl('tel:62999')).toBe('tel:62999')
  })
  it('link que executa código, vindo de outro aparelho, sai sem endereço', () => {
    const mark = schema.marks.link.create({ href: 'javascript:alert(1)' })
    expect(JSON.stringify(schema.marks.link.spec.toDOM!(mark, true))).not.toContain('javascript')
  })
  it('recusa o que executa código ou não é endereço', () => {
    for (const bad of ['', 'javascript:alert(1)', ' JaVaScript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', 'mercado']) expect(safeUrl(bad)).toBeNull()
  })
})

describe('lembrete preso à linha', () => {
  const m = (text: string, id: string): Json => ({ ...p(text), attrs: { lembrete: id } })
  const marks = (d: Doc) => {
    const out: string[] = []
    d.descendants((n) => void (n.attrs.lembrete && out.push(`${n.type.name}:${n.textContent}=${n.attrs.lembrete}`)))
    return out
  }
  // f: o que a pessoa fez; depois entra o conserto
  const edit = (d: Doc, f: (tr: EditorState['tr']) => EditorState['tr']) => {
    const done = EditorState.create({ doc: d }).applyTransaction(f(EditorState.create({ doc: d }).tr))
    const tr = done.state.tr
    keepMarks(d, tr, (pos) => done.transactions.reduce((x, t) => t.mapping.map(x, 1), pos))
    tr.doc.check()
    return marks(tr.doc)
  }
  const start = (d: Doc, text: string) => {
    let at = -1
    d.descendants((n, pos) => void (at < 0 && n.isTextblock && n.textContent === text && (at = pos)))
    return at
  }
  const d = doc(p('Nota'), p('antes'), m('pagar luz', 'a'), p('depois'))

  it('trocar o estilo da linha não perde o lembrete', () => {
    expect(edit(d, (tr) => tr.setNodeMarkup(start(d, 'pagar luz'), schema.nodes.heading, { level: 2 }))).toEqual(['heading:pagar luz=a'])
    expect(edit(d, (tr) => tr.setNodeMarkup(start(d, 'pagar luz'), schema.nodes.codeBlock))).toEqual(['codeBlock:pagar luz=a'])
  })
  it('Return no começo leva o lembrete com o texto; no meio, fica na primeira parte', () => {
    const at = start(d, 'pagar luz') + 1
    expect(edit(d, (tr) => tr.split(at, 1, [{ type: schema.nodes.paragraph }]))).toEqual(['paragraph:pagar luz=a'])
    expect(edit(d, (tr) => tr.split(at + 5, 1, [{ type: schema.nodes.paragraph }]))).toEqual(['paragraph:pagar=a'])
    // na checklist a divisão copia o id para as duas partes
    expect(edit(d, (tr) => tr.split(at))).toEqual(['paragraph:pagar luz=a'])
    expect(edit(d, (tr) => tr.split(at + 5))).toEqual(['paragraph:pagar=a'])
  })
  it('linha copiada não vira outro lembrete', () => {
    const at = start(d, 'pagar luz')
    const two = edit(d, (tr) => tr.insert(at, tr.doc.nodeAt(at)!))
    expect(two).toEqual(['paragraph:pagar luz=a'])
  })
  it('juntar com a linha de cima leva o lembrete', () => {
    expect(edit(d, (tr) => tr.join(start(d, 'pagar luz')))).toEqual(['paragraph:antespagar luz=a'])
  })
  it('apagar a linha ou o texto dela não passa o lembrete para outra igual', () => {
    const two = doc(p('Nota'), m('pagar luz', 'a'), p('pagar luz'))
    const at = start(two, 'pagar luz')
    const size = two.nodeAt(at)!.nodeSize
    expect(edit(two, (tr) => tr.delete(at, at + size))).toEqual([])
    expect(edit(two, (tr) => tr.delete(at + 1, at + size - 1))).toEqual(['paragraph:=a'])
    expect(edit(d, (tr) => tr.delete(start(d, 'pagar luz'), start(d, 'depois')))).toEqual([])
  })
})
