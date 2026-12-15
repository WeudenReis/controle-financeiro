import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type Db } from '../db/client'
import { seedDefaultBoard } from '../db/seed'
import { createBoard, createCard, createColumn, deleteBoard, deleteColumn, deleteCard, getCard, listBoards, updateCard } from './boards'

let db: Db
beforeAll(async () => {
  db = await createTestDb()
})

describe('quadro', () => {
  it('semente: Meus planos com 4 colunas, e não repete', async () => {
    expect(await seedDefaultBoard(db)).toBe(false)
    const [b] = await listBoards(db)
    expect(b.name).toBe('Meus planos')
    expect(b.columns.map(c => c.name)).toEqual(['Ideias', 'A fazer', 'Em andamento', 'Feito'])
  })

  it('move cartão entre colunas, reordena por position e cascata ao apagar coluna', async () => {
    const [b] = await listBoards(db)
    const [ideias, afazer] = b.columns
    const c1 = await createCard(db, { column_id: ideias.id, title: 'Viagem', amount: 3500.9, label: 'azul' })
    const c2 = await createCard(db, { column_id: ideias.id, title: 'Notebook' })
    expect(c1.amount).toBe(3500.9)
    expect(c2.position).toBeGreaterThan(c1.position)

    const moved = await updateCard(db, c1.id, { column_id: afazer.id })
    expect(moved?.column_id).toBe(afazer.id)
    let boards = await listBoards(db)
    expect(boards[0].columns[0].cards.map(c => c.title)).toEqual(['Notebook'])
    expect(boards[0].columns[1].cards.map(c => c.title)).toEqual(['Viagem'])

    // mover para o topo da mesma coluna com position fracionária
    const c3 = await createCard(db, { column_id: afazer.id, title: 'Curso' })
    await updateCard(db, c3.id, { position: moved!.position - 0.5 })
    boards = await listBoards(db)
    expect(boards[0].columns[1].cards.map(c => c.title)).toEqual(['Curso', 'Viagem'])

    // cascata: apagar a coluna apaga os cartões dela
    const r = await deleteColumn(db, afazer.id)
    expect(r).toEqual({ result: 'ok', cards: 2 })
    expect(await getCard(db, c1.id)).toBeNull()
    expect(await getCard(db, c2.id)).not.toBeNull()
  })

  it('não apaga a última coluna do quadro nem o último quadro', async () => {
    const b2 = await createBoard(db, 'Casa')
    const col = await createColumn(db, b2.id, 'Única')
    expect((await deleteColumn(db, col.id)).result).toBe('last')
    expect(await deleteBoard(db, b2.id)).toBe('ok')
    const [first] = await listBoards(db)
    expect(await deleteBoard(db, first.id)).toBe('last')
    expect(await deleteBoard(db, '00000000-0000-4000-8000-000000000000')).toBe('not_found')
    const c = await createCard(db, { column_id: first.columns[0].id, title: 'Teste' })
    expect(await deleteCard(db, c.id)).toBe(true)
    expect(await deleteCard(db, c.id)).toBe(false)
  })
})
