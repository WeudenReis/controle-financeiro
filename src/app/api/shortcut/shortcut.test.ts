import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ActivityEntry, ShortcutInfo, Snapshot, Wallet } from '@/types/finance'
import { isPublicPath } from '@/lib/server/auth'
import { createTestDb, setDbForTests } from '@/lib/server/db/client'
import { DELETE as desligar, GET as ver, POST as gerar } from './route'
import { POST as comprar } from './purchase/route'
import { GET as atividade } from '../activity/route'
import { GET as snapshot } from '../snapshot/route'
import { POST as carteira } from '../wallets/route'

const none = { params: Promise.resolve({}) }
const req = (method: string, path: string, body?: unknown) => new Request(`http://localhost${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const json = async <T,>(r: Response | Promise<Response>) => (await (await r).json()) as T
const snap = () => json<Snapshot>(snapshot(req('GET', '/api/snapshot'), none))
const comprarCom = (body: unknown) => comprar(req('POST', '/api/shortcut/purchase', body), none)
const info = async () => (await json<{ shortcut: ShortcutInfo | null }>(ver(req('GET', '/api/shortcut'), none))).shortcut

let w: Wallet
let code = ''
beforeAll(async () => {
  vi.stubEnv('APP_PASSWORD', 'senha-certa')
  vi.stubEnv('SESSION_SECRET', 's'.repeat(40))
  setDbForTests(await createTestDb())
})
afterAll(() => {
  setDbForTests(null)
  vi.unstubAllEnvs()
})

describe('Atalho do iPhone', () => {
  it('só a rota de compra é pública; gerar código exige sessão', async () => {
    expect([isPublicPath('/api/shortcut/purchase'), isPublicPath('/api/shortcut'), isPublicPath('/api/shortcut/purchase/x')]).toEqual([true, false, false])
    expect((await gerar(req('POST', '/api/shortcut', { wallet_id: crypto.randomUUID() }), none)).status).toBe(401)
    expect((await comprarCom({ codigo: 'qualquer', valor: '10,00', lugar: 'Loja' })).status).toBe(401)
    // o resto do teste é o dono, sem senha
    vi.stubEnv('APP_PASSWORD', '')
    w = await json<Wallet>(carteira(req('POST', '/api/wallets', { name: 'Caju', balance: 300 }), none))
    const r = await json<{ code: string }>(gerar(req('POST', '/api/shortcut', { wallet_id: w.id }), none))
    code = r.code
    expect(code).toMatch(/^poupi-[\w-]{32}$/)
    expect(JSON.stringify(await info())).not.toContain(code)
  })

  it('compra entra na carteira com categoria pelo lugar, e a resposta não revela dados', async () => {
    const r = await comprarCom({ codigo: code, valor: 'R$ 150,00', lugar: 'AUTO POSTO CENTRAL LTDA' })
    expect(await r.json()).toEqual({ ok: true, mensagem: 'R$ 150,00 em Transporte' })
    const s = await snap()
    expect(s.transactions[0]).toMatchObject({ description: 'Auto Posto Central LTDA', amount: 150, type: 'despesa', category: 'Transporte', wallet_id: w.id })
    expect(s.wallets[0].balance).toBe(150)
    expect((await info())!.last).toMatchObject({ place: 'Auto Posto Central LTDA', amount: 150 })
  })

  it('disparo repetido não duplica; mesmo valor em outro lugar entra; lugar desconhecido vai para Outros', async () => {
    const a = { codigo: code, valor: '12.5', lugar: 'ZZ COMERCIO' }
    await Promise.all([comprarCom(a), comprarCom(a)])
    await comprarCom({ ...a, lugar: 'Padaria Pão Bom' })
    const s = await snap()
    expect(s.transactions.filter(t => t.amount === 12.5).map(t => [t.description, t.category]).sort()).toEqual([['Padaria Pão Bom', 'Alimentação'], ['Zz Comercio', 'Outros']])
  })

  it('sem valor: teste de conexão não lança nada; com lugar, avisa na atividade', async () => {
    const n = (await snap()).transactions.length
    expect((await json<{ mensagem: string }>(comprarCom({ codigo: code, valor: '', lugar: '' }))).mensagem).toMatch(/Conectado/)
    await comprarCom({ codigo: code, lugar: 'Mercado Azul' })
    expect((await snap()).transactions.length).toBe(n)
    const { entries } = await json<{ entries: ActivityEntry[] }>(atividade(req('GET', '/api/activity?limit=2'), none))
    expect(entries.map(e => e.summary).join(' ')).toMatch(/Mercado Azul.*sem o valor/)
  })

  it('valor absurdo é recusado; gerar outro código ou desligar invalida o antigo', async () => {
    expect((await comprarCom({ codigo: code, valor: '50.000,00', lugar: 'x' })).status).toBe(400)
    const novo = (await json<{ code: string }>(gerar(req('POST', '/api/shortcut', { wallet_id: w.id }), none))).code
    expect((await comprarCom({ codigo: code, valor: '1,00', lugar: 'x' })).status).toBe(401)
    await desligar(req('DELETE', '/api/shortcut'), none)
    expect((await comprarCom({ codigo: novo, valor: '1,00', lugar: 'x' })).status).toBe(401)
    expect(await info()).toBeNull()
  })
})
