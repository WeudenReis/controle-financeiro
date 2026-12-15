// Porta de entrada: limite de tentativas sob rajada, teto global, saída anônima e segunda barreira.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_COOKIE } from '@/lib/server/auth'
import { MAX_FAILURES_GLOBAL } from '@/lib/server/auth-attempts'
import { getRev } from '@/lib/server/changes'
import { createTestDb, setDbForTests, type Db } from '@/lib/server/db/client'
import { activityLog, loginAttempts } from '@/lib/server/db/schema'
import { POST as entrar } from './route'
import { POST as sair } from './logout/route'
import { GET as snapshot } from '../snapshot/route'

const none = { params: Promise.resolve({}) }
const BASE = 'https://app.exemplo'
let db: Db

const tentar = (password: string, ip = '1.1.1.1') =>
  entrar(
    new Request(`${BASE}/api/gate`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ password }) }),
    none,
  )
const cookieDe = (r: Response) => `${SESSION_COOKIE}=${/poupi_session=([^;]+)/.exec(r.headers.get('set-cookie') || '')![1]}`

beforeEach(async () => {
  db = await createTestDb()
  setDbForTests(db)
  vi.stubEnv('APP_PASSWORD', 'senha-certa')
  vi.stubEnv('SESSION_SECRET', 's'.repeat(40))
})
afterEach(() => {
  setDbForTests(null)
  vi.unstubAllEnvs()
})

describe('limite de tentativas', () => {
  it('rajada em paralelo: só 5 senhas são conferidas, e a certa no meio da rajada não entra', async () => {
    const rs = await Promise.all([...Array.from({ length: 20 }, (_, i) => tentar(`errada-${i}`)), tentar('senha-certa')])
    const conta = rs.reduce<Record<number, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {})
    expect(conta).toEqual({ 401: 4, 429: 17 })
    expect((await db.select().from(loginAttempts)).length).toBe(5)
    // um aviso só no registro, para o dono ver
    expect((await db.select().from(activityLog)).map(a => a.action)).toEqual(['bloqueou'])
  })

  it('trocar de endereço não dá tentativas infinitas', async () => {
    const at = new Date()
    await db.insert(loginAttempts).values(Array.from({ length: MAX_FAILURES_GLOBAL }, (_, i) => ({ ip: `10.0.0.${i}`, success: false, at })))
    expect((await tentar('errada', '99.9.9.9')).status).toBe(429)
  })
})

describe('sessão', () => {
  it('entrar dá um cookie que abre o snapshot; sem ele a própria rota recusa, mesmo sem o middleware', async () => {
    const url = `${BASE}/api/snapshot`
    expect((await snapshot(new Request(url), none)).status).toBe(401)
    const cookie = cookieDe(await tentar('senha-certa'))
    expect((await snapshot(new Request(url, { headers: { cookie } }), none)).status).toBe(200)
    // trocar a senha derruba a sessão antiga
    vi.stubEnv('APP_PASSWORD', 'senha-nova')
    expect((await snapshot(new Request(url, { headers: { cookie } }), none)).status).toBe(401)
  })

  it('sair de todos os aparelhos derruba as sessões abertas, e entrar de novo funciona', async () => {
    const url = `${BASE}/api/snapshot`
    const abre = async (cookie: string) => (await snapshot(new Request(url, { headers: { cookie } }), none)).status
    const [pc, celular] = [cookieDe(await tentar('senha-certa')), cookieDe(await tentar('senha-certa', '2.2.2.2'))]
    await sair(new Request(`${BASE}/api/gate/logout?all=1`, { method: 'POST', headers: { cookie: pc } }), none)
    expect([await abre(pc), await abre(celular)]).toEqual([401, 401])
    // anônimo não consegue derrubar ninguém
    await new Promise(r => setTimeout(r, 1100))
    const nova = cookieDe(await tentar('senha-certa'))
    await sair(new Request(`${BASE}/api/gate/logout?all=1`, { method: 'POST' }), none)
    expect(await abre(nova)).toBe(200)
  })

  it('saída anônima não suja o registro nem acorda os aparelhos', async () => {
    const post = (cookie?: string) => sair(new Request(`${BASE}/api/gate/logout`, { method: 'POST', headers: cookie ? { cookie } : {} }), none)
    for (let i = 0; i < 5; i++) expect((await post()).status).toBe(200)
    expect(await getRev(db)).toBe(0)
    expect(await db.select().from(activityLog)).toHaveLength(0)
    await post(cookieDe(await tentar('senha-certa')))
    expect((await db.select().from(activityLog)).map(a => a.action).sort()).toEqual(['entrou', 'saiu'])
  })
})
