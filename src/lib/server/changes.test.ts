import { beforeAll, describe, expect, it, vi } from 'vitest'
import { deviceFromUserAgent, getRev, recordChange } from './changes'
import { activityLog } from './db/schema'
import { createTestDb, type Db } from './db/client'
import * as realtime from './realtime'
import { listActivity } from './repo/activity'
import { createTransaction } from './repo/transactions'
import { buildSnapshot } from './repo/snapshot'

let db: Db
beforeAll(async () => {
  db = await createTestDb()
})

describe('recordChange', () => {
  it('sobe o rev de 1 em 1, grava a atividade e leitura não mexe no rev', async () => {
    expect(await getRev(db)).toBe(0)
    const r1 = await recordChange(db, { action: 'criou', entity: 'goal', summary: 'Meta Carro novo criada', device: 'iPhone' })
    const r2 = await recordChange(db, { action: 'apagou', entity: 'goal', entity_id: 'abc', summary: 'Meta Carro novo apagada' })
    expect([r1, r2]).toEqual([1, 2])
    await buildSnapshot(db)
    await listActivity(db)
    expect(await getRev(db)).toBe(2)
    const entries = (await listActivity(db)).entries
    expect(entries.map(e => e.summary)).toEqual(['Meta Carro novo apagada', 'Meta Carro novo criada'])
    expect(entries[1].device).toBe('iPhone')
    expect(entries[0].entity_id).toBe('abc')
  })

  it('chamadas simultâneas não perdem contagem', async () => {
    const before = await getRev(db)
    await Promise.all(Array.from({ length: 5 }, (_, i) => recordChange(db, { action: 'criou', entity: 'goal', summary: `Meta ${i}` })))
    expect(await getRev(db)).toBe(before + 5)
  })

  it('falha no aviso de tempo real não derruba a gravação', async () => {
    const spy = vi.spyOn(realtime, 'notifyChange').mockRejectedValueOnce(new Error('canal fora do ar'))
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const before = await getRev(db)
    await expect(recordChange(db, { action: 'criou', entity: 'goal', summary: 'Meta resiliente' })).resolves.toBe(before + 1)
    expect(err).toHaveBeenCalled()
    spy.mockRestore()
    err.mockRestore()
  })

  it('o aviso recebe o rev novo', async () => {
    const spy = vi.spyOn(realtime, 'notifyChange')
    const rev = await recordChange(db, { action: 'criou', entity: 'goal', summary: 'Meta aviso' })
    expect(spy).toHaveBeenCalledWith(rev)
    spy.mockRestore()
  })

  it('o repositório sozinho não grava atividade (quem chama é a rota)', async () => {
    const before = await getRev(db)
    await createTransaction(db, { description: 'x', amount: 1, type: 'despesa', category: 'Outros', date: '2026-12-01' })
    expect(await getRev(db)).toBe(before)
  })
})

describe('listActivity', () => {
  it('pagina por before e respeita o limite', async () => {
    const d = await createTestDb()
    for (let i = 1; i <= 5; i++) {
      await recordChange(d, { action: 'criou', entity: 'goal', summary: `Meta ${i}` })
      await new Promise(r => setTimeout(r, 5))
    }
    const p1 = (await listActivity(d, { limit: 2 })).entries
    expect(p1.map(e => e.summary)).toEqual(['Meta 5', 'Meta 4'])
    const p2 = (await listActivity(d, { limit: 2, before: new Date(p1[1].at) })).entries
    expect(p2.map(e => e.summary)).toEqual(['Meta 3', 'Meta 2'])
    const p3 = (await listActivity(d, { limit: 2, before: new Date(p2[1].at) })).entries
    expect(p3.map(e => e.summary)).toEqual(['Meta 1'])
    expect((await listActivity(d, { limit: 9999 })).entries).toHaveLength(5)
  })
})

describe('deviceFromUserAgent', () => {
  it('reconhece os aparelhos', () => {
    expect(deviceFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iPhone')
    expect(deviceFromUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('Android')
    expect(deviceFromUserAgent('Mozilla/5.0 (X11; Linux x86_64) Firefox/130')).toBe('Linux')
    expect(deviceFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows')
    expect(deviceFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('Mac')
    expect(deviceFromUserAgent('curl/8.0')).toBeNull()
    expect(deviceFromUserAgent(null)).toBeNull()
  })
})

describe('atividade em páginas, com busca e período', () => {
  it('filtra por texto sem acento, por tipo e por dia de Brasília, e o total conta o filtro inteiro', async () => {
    const d = await createTestDb()
    const põe = (summary: string, at: string, entity: 'transaction' | 'goal' = 'transaction', device: string | null = null) =>
      d.insert(activityLog).values({ action: 'criou', entity, summary, device, at: new Date(at) })
    await põe('Gasto em Pão de Açúcar', '2026-12-10T12:00:00Z', 'transaction', 'iPhone')
    await põe('Meta Viagem criada', '2026-12-11T01:30:00Z', 'goal') // 22h30 do dia 10 em Brasília
    await põe('Gasto em Farmácia 100%', '2026-12-11T12:00:00Z')
    const s = async (o: object) => (await listActivity(d, o)).entries.map(e => e.summary)
    expect(await s({ q: 'PAO de acucar' })).toEqual(['Gasto em Pão de Açúcar'])
    expect(await s({ q: 'iphone' })).toEqual(['Gasto em Pão de Açúcar'])
    expect(await s({ q: '100%' })).toEqual(['Gasto em Farmácia 100%'])
    expect(await s({ q: '%' })).toEqual(['Gasto em Farmácia 100%'])
    expect(await s({ entities: ['goal'] })).toEqual(['Meta Viagem criada'])
    expect(await s({ from: '2026-12-10', to: '2026-12-10' })).toEqual(['Meta Viagem criada', 'Gasto em Pão de Açúcar'])
    expect(await s({ from: '2026-12-11' })).toEqual(['Gasto em Farmácia 100%'])
    const p2 = await listActivity(d, { limit: 2, page: 2 })
    expect(p2.total).toBe(3)
    expect(p2.entries.map(e => e.summary)).toEqual(['Gasto em Pão de Açúcar'])
  })
})
