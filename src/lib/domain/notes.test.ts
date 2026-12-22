import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import type { NoteSummary } from '@/types/finance'
import { NOTE_FIELD, noteText } from './note-text'
import { groupNotes, longDate, noteTags, rowDate, sortNotes } from './notes'

const nota = (id: string, edited_at: string, pinned = false): NoteSummary => ({ id, folder_id: null, title: id, preview: '', excerpt: '', tags: [], pinned, edited_at, created_at: edited_at, deleted_at: null })

describe('groupNotes', () => {
  it('fixadas, hoje, ontem, semana, mês, mês do ano e ano, no horário de Brasília', () => {
    const r = groupNotes(
      [
        nota('fixa', '2025-01-01T12:00:00Z', true),
        nota('hoje', '2026-12-21T12:00:00Z'),
        nota('madrugada', '2026-12-21T02:00:00Z'), // ainda é dia 20 aqui
        nota('semana', '2026-12-15T12:00:00Z'),
        nota('mes', '2026-11-25T12:00:00Z'),
        nota('marco', '2026-03-10T12:00:00Z'),
        nota('antiga', '2025-03-10T12:00:00Z'),
      ],
      '2026-12-21',
    )
    expect(r.map((g) => [g.label, g.notes.map((n) => n.id).join()])).toEqual([
      ['Fixadas', 'fixa'],
      ['Hoje', 'hoje'],
      ['Ontem', 'madrugada'],
      ['7 Dias Anteriores', 'semana'],
      ['30 Dias Anteriores', 'mes'],
      ['Março', 'marco'],
      ['2025', 'antiga'],
    ])
  })
})

describe('ordem e datas da lista', () => {
  const velha = { ...nota('b10', '2026-12-01T12:00:00Z'), created_at: '2026-12-20T12:00:00Z' }
  const nova = nota('b9', '2026-12-10T12:00:00Z')
  const fixa = nota('z', '2020-01-01T12:00:00Z', true)
  const ids = (l: NoteSummary[]) => l.map((n) => n.id)
  it('por edição, criação ou título, com as fixadas sempre em cima', () => {
    expect(ids(sortNotes([velha, nova, fixa], 'edited'))).toEqual(['z', 'b9', 'b10'])
    expect(ids(sortNotes([velha, nova, fixa], 'created'))).toEqual(['z', 'b10', 'b9'])
    expect(ids(sortNotes([velha, nova, fixa], 'title'))).toEqual(['z', 'b9', 'b10'])
    expect(groupNotes(sortNotes([velha, nova, fixa], 'title'), '2026-12-21', 'title').map((g) => g.label)).toEqual(['Fixadas', 'Notas'])
  })
  it('hoje mostra a hora, a semana mostra o dia, antes disso a data', () => {
    expect(['2026-12-21T17:32:00Z', '2026-12-21T01:00:00Z', '2026-12-15T12:00:00Z', '2026-12-14T12:00:00Z'].map((d) => rowDate(d, '2026-12-21'))).toEqual(['14:32', 'Ontem', 'Terça-feira', '14/12/2026'])
  })
  it('data no alto da nota', () => {
    expect(longDate('2026-12-22T17:32:00Z')).toBe('22 de dezembro de 2026 às 14:32')
  })
})

describe('etiquetas', () => {
  it('uma palavra depois do #, sem repetir e sem confundir com número ou endereço', () => {
    expect(noteTags('Feira #casa #Casa\n#contas-fixas (#ação) #1 a#b site.com/#topo ##x')).toEqual(['casa', 'contas-fixas', 'ação'])
  })
})

describe('noteText', () => {
  it('título é a primeira linha com texto; itens de lista viram linhas; formato não entra', () => {
    const doc = new Y.Doc()
    const el = (name: string, ...kids: Array<Y.XmlElement | Y.XmlText>) => {
      const e = new Y.XmlElement(name)
      e.insert(0, kids)
      return e
    }
    const forte = new Y.XmlText()
    forte.insert(0, 'arroz')
    forte.format(0, 5, { bold: {} })
    doc.getXmlFragment(NOTE_FIELD).insert(0, [
      el('paragraph'),
      el('heading', new Y.XmlText('  Mercado  ')),
      el('taskList', el('taskItem', el('paragraph', forte)), el('taskItem', el('paragraph', new Y.XmlText('feijão')))),
    ])
    expect(noteText(doc)).toEqual({ title: 'Mercado', preview: 'arroz feijão', body: 'Mercado\narroz\nfeijão' })
  })
  it('nota vazia', () => {
    expect(noteText(new Y.Doc())).toEqual({ title: '', preview: '', body: '' })
  })
})
