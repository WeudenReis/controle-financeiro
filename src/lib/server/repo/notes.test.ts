// Notas: escrita somada de dois aparelhos, reenvio, busca, apagadas e pastas (PGlite em memória).
import { beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { NOTE_FIELD, noteText } from '@/lib/domain/note-text'
import { createTestDb, type Db } from '../db/client'
import { createFolder, deleteFolder, destroyNote, getNote, lastNote, listNotes, patchNote, syncNote } from './notes'

const ID = '11111111-1111-4111-8111-111111111111'
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const un64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))

let db: Db
beforeEach(async () => {
  db = await createTestDb()
})

// Um "aparelho": documento próprio que só conversa com o servidor.
class Device {
  doc = new Y.Doc()
  constructor(readonly by: string) {}
  write(text: string) {
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText(text)])
    const root = this.doc.getXmlFragment(NOTE_FIELD)
    root.insert(root.length, [p])
  }
  clear() {
    const root = this.doc.getXmlFragment(NOTE_FIELD)
    root.delete(0, root.length)
  }
  async sync(extra: { create?: { folder_id: string | null }; place?: { pos: number } } = {}, now?: Date) {
    const r = await syncNote(db, ID, { by: this.by, have: b64(Y.encodeStateVector(this.doc)), update: b64(Y.encodeStateAsUpdate(this.doc)), ...extra }, now)
    Y.applyUpdate(this.doc, un64(r.update))
    return r
  }
  get body() {
    return noteText(this.doc).body
  }
}
const create = { folder_id: null }

describe('syncNote', () => {
  it('o que um aparelho escreve aparece no outro, com o lugar do cursor', async () => {
    const pc = new Device('pc')
    const cel = new Device('celular')
    pc.write('Mercado')
    pc.write('arroz e feijão')
    const r = await pc.sync({ create, place: { pos: 12 } })
    expect(r).toMatchObject({ created: true, changed: true, version: 1 })
    const lido = await syncNote(db, ID, { by: 'celular', have: '' })
    Y.applyUpdate(cel.doc, un64(lido.update))
    expect(cel.body).toBe('Mercado\narroz e feijão')
    expect(lido.place).toMatchObject({ pos: 12, by: 'pc' })
    expect(await lastNote(db)).toMatchObject({ id: ID, by: 'pc' })
  })

  it('dois aparelhos escrevendo ao mesmo tempo: nada se perde e os dois ficam iguais', async () => {
    const pc = new Device('pc')
    const cel = new Device('celular')
    pc.write('Título')
    await pc.sync({ create })
    await cel.sync()
    pc.write('do computador')
    cel.write('do celular')
    await Promise.all([pc.sync(), cel.sync()])
    await pc.sync()
    await cel.sync()
    expect(pc.body).toBe(cel.body)
    expect(pc.body).toContain('do computador')
    expect(pc.body).toContain('do celular')
  })

  it('reenviar a mesma escrita não duplica nem sobe a versão', async () => {
    const pc = new Device('pc')
    pc.write('uma vez')
    await pc.sync({ create })
    const again = await pc.sync({ create })
    expect(again).toMatchObject({ created: false, changed: false, version: 1 })
    expect((await listNotes(db)).notes[0]).toMatchObject({ title: 'uma vez', preview: '' })
  })

  it('apagar texto também chega: a exclusão conta como escrita', async () => {
    const pc = new Device('pc')
    pc.write('some')
    await pc.sync({ create })
    pc.clear()
    expect((await pc.sync()).changed).toBe(true)
    expect((await getNote(db, ID))?.title).toBe('')
    expect(await destroyNote(db, ID)).toBe('ok')
  })

  it('nota que não existe dá 404; dado estragado dá 400 e não grava', async () => {
    await expect(syncNote(db, ID, { by: 'pc', have: '' })).rejects.toMatchObject({ status: 404 })
    const pc = new Device('pc')
    pc.write('boa')
    await pc.sync({ create })
    await expect(syncNote(db, ID, { by: 'pc', have: '', update: b64(new Uint8Array([9, 9, 9, 9])) })).rejects.toMatchObject({ status: 400 })
    expect((await getNote(db, ID))?.title).toBe('boa')
  })

  it('escrita que chega sem a parte anterior é recusada (409), nunca aceita calada', async () => {
    const pc = new Device('pc')
    const parts: Uint8Array[] = []
    pc.write('um')
    await pc.sync({ create })
    pc.doc.on('update', (u: Uint8Array) => parts.push(u))
    pc.write('dois')
    pc.write('três')
    await expect(syncNote(db, ID, { by: 'pc', have: '', update: b64(parts[1]) })).rejects.toMatchObject({ status: 409 })
    await pc.sync()
    expect((await listNotes(db, 'tres')).notes).toHaveLength(1)
  })

  it('caractere nulo de colagem não derruba a gravação', async () => {
    const pc = new Device('pc')
    pc.write('de\u0000PDF')
    await pc.sync({ create })
    expect((await getNote(db, ID))?.title).toBe('de PDF')
  })

  it('só mexer o cursor não muda a data da nota', async () => {
    const pc = new Device('pc')
    pc.write('a')
    await pc.sync({ create }, new Date('2026-12-01T10:00:00Z'))
    await syncNote(db, ID, { by: 'celular', have: '', place: { pos: 1 } }, new Date('2026-12-02T10:00:00Z'))
    expect((await getNote(db, ID))?.edited_at).toBe('2026-12-01T10:00:00.000Z')
    expect(await lastNote(db)).toMatchObject({ by: 'pc' })
  })
})

describe('lista, apagadas e pastas', () => {
  const salvar = async (text: string, folder_id: string | null = null) => {
    const d = new Device('pc')
    d.write(text)
    await d.sync({ create: { folder_id } })
  }

  it('busca sem acento e sem curinga', async () => {
    await salvar('Reunião com 100% de presença')
    expect((await listNotes(db, 'reuniao')).notes).toHaveLength(1)
    expect((await listNotes(db, '100%')).notes).toHaveLength(1)
    expect((await listNotes(db, '%x')).notes).toHaveLength(0)
  })

  it('a lista traz etiquetas e o começo do texto; a busca mostra o trecho achado', async () => {
    const pc = new Device('pc')
    pc.write('Viagem #férias')
    for (let i = 0; i < 40; i++) pc.write(`passeio ${i}`)
    pc.write('levar o cartão de vacinação #saúde')
    await pc.sync({ create })
    const [n] = (await listNotes(db)).notes
    expect(n.tags).toEqual(['férias', 'saúde'])
    expect(n.excerpt.split('\n').slice(0, 2)).toEqual(['passeio 0', 'passeio 1'])
    expect(n).not.toHaveProperty('body')
    expect((await listNotes(db, 'vacinacao')).notes[0].preview).toBe('levar o cartão de vacinação #saúde')
    expect((await listNotes(db, 'viagem')).notes[0].preview).toBe(n.preview)
  })

  it('nota viva não é apagada de vez; apagada some depois de 30 dias', async () => {
    await salvar('fica')
    expect(await destroyNote(db, ID)).toBe('in_use')
    await patchNote(db, ID, { deleted: true })
    expect(await lastNote(db)).toBeNull()
    expect((await listNotes(db, '', new Date(Date.now() + 29 * 86_400_000))).notes).toHaveLength(1)
    expect((await listNotes(db, '', new Date(Date.now() + 31 * 86_400_000))).notes).toHaveLength(0)
  })

  it('apagar a pasta deixa as notas sem pasta', async () => {
    const pasta = await createFolder(db, 'Casa')
    await salvar('conta de luz', pasta.id)
    expect((await getNote(db, ID))?.folder_id).toBe(pasta.id)
    expect(await deleteFolder(db, pasta.id)).toBe(true)
    expect((await getNote(db, ID))?.folder_id).toBeNull()
  })
})
