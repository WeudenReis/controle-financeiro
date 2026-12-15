import { NextRequest } from 'next/server'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { middleware } from '@/middleware'
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
  clientIp,
  getAuthConfig,
  isPublicPath,
  safeEqual,
  signSession,
  verifySession,
} from './auth'
import { MAX_FAILURES, WINDOW_MS, countRecentFailures, getAttemptStatus, recordAttempt, waitMessage } from './auth-attempts'
import { createTestDb, type Db } from './db/client'

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres!!'

afterEach(() => vi.unstubAllEnvs())

describe('sessão assinada', () => {
  it('assina e verifica; exp = 30 dias', async () => {
    const now = Date.UTC(2026, 11, 15, 12)
    const t = await signSession(SECRET, now)
    const p = await verifySession(t, SECRET, now + 1000)
    expect(p).not.toBeNull()
    expect(p!.exp - p!.iat).toBe(SESSION_MAX_AGE_S)
    expect(SESSION_MAX_AGE_S).toBe(2592000)
  })

  it('sessão vencida é recusada', async () => {
    const now = Date.UTC(2026, 11, 15, 12)
    const t = await signSession(SECRET, now)
    expect(await verifySession(t, SECRET, now + (SESSION_MAX_AGE_S - 5) * 1000)).not.toBeNull()
    expect(await verifySession(t, SECRET, now + (SESSION_MAX_AGE_S + 5) * 1000)).toBeNull()
  })

  it('assinatura ou conteúdo adulterado é recusado', async () => {
    const t = await signSession(SECRET)
    const [body, sig] = t.split('.')
    expect(await verifySession(`${body}.${sig.slice(0, -2)}AA`, SECRET)).toBeNull()
    const forged = btoa(JSON.stringify({ iat: 1, exp: 99999999999 })).replace(/=+$/, '')
    expect(await verifySession(`${forged}.${sig}`, SECRET)).toBeNull()
    expect(await verifySession(t, SECRET + 'x')).toBeNull()
    for (const lixo of ['', 'abc', 'a.b.c', '.', 'a.', '.b', '%%%.%%%', undefined, null]) {
      expect(await verifySession(lixo as string, SECRET)).toBeNull()
    }
  })

  it('safeEqual compara senhas', async () => {
    expect(await safeEqual('abc', 'abc')).toBe(true)
    expect(await safeEqual('abc', 'abd')).toBe(false)
    expect(await safeEqual('abc', 'abcd')).toBe(false)
    expect(await safeEqual('', '')).toBe(true)
  })

  it('clientIp usa o primeiro x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' }))).toBe('1.2.3.4')
    expect(clientIp(new Headers({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9')
    expect(clientIp(new Headers())).toBe('desconhecido')
  })
})

describe('configuração de acesso', () => {
  it('produção sem APP_PASSWORD ou sem SESSION_SECRET (ou curto) bloqueia', () => {
    expect(getAuthConfig({ NODE_ENV: 'production' }).mode).toBe('locked')
    expect(getAuthConfig({ NODE_ENV: 'production', APP_PASSWORD: 'x' }).mode).toBe('locked')
    expect(getAuthConfig({ NODE_ENV: 'production', SESSION_SECRET: SECRET }).mode).toBe('locked')
    expect(getAuthConfig({ NODE_ENV: 'production', APP_PASSWORD: 'x', SESSION_SECRET: 'curto' }).mode).toBe('locked')
    expect(getAuthConfig({ NODE_ENV: 'production', APP_PASSWORD: 'x', SESSION_SECRET: SECRET }).mode).toBe('protected')
  })
  it('fora de produção: sem senha aberto; com senha e sem segredo bloqueia', () => {
    expect(getAuthConfig({ NODE_ENV: 'development' }).mode).toBe('open')
    expect(getAuthConfig({}).mode).toBe('open')
    expect(getAuthConfig({ NODE_ENV: 'development', APP_PASSWORD: 'x' }).mode).toBe('locked')
    expect(getAuthConfig({ NODE_ENV: 'development', APP_PASSWORD: 'x', SESSION_SECRET: SECRET }).mode).toBe('protected')
  })
  it('caminhos públicos', () => {
    for (const p of ['/entrar', '/api/gate', '/api/gate/logout', '/api/cron/sync', '/manifest.json', '/sw.js', '/offline.html', '/icons/icon-192.png', '/apple-touch-icon.png', '/_next/static/x.js']) {
      expect(isPublicPath(p)).toBe(true)
    }
    for (const p of ['/dashboard', '/api/snapshot', '/api/cron/sync/x', '/api/transactions', '/']) expect(isPublicPath(p)).toBe(false)
  })
})

describe('middleware', () => {
  const req = (path: string, cookie?: string) =>
    new NextRequest(`http://localhost:3001${path}`, { headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {} })

  it('produção sem variáveis: páginas vão para /entrar com aviso, API responde 503', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_PASSWORD', '')
    vi.stubEnv('SESSION_SECRET', '')
    const page = await middleware(req('/dashboard'))
    expect(page.status).toBe(307)
    expect(page.headers.get('location')).toContain('/entrar?aviso=config')
    const apiRes = await middleware(req('/api/snapshot'))
    expect(apiRes.status).toBe(503)
    expect(((await apiRes.json()) as { error: string }).error).toMatch(/bloqueado/)
    expect((await middleware(req('/api/cron/sync'))).status).toBe(503)
    expect((await middleware(req('/entrar?aviso=config'))).headers.get('x-middleware-next')).toBe('1')
  })

  it('com senha: sem sessão página redireciona e API dá 401; com sessão passa', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_PASSWORD', 'senha')
    vi.stubEnv('SESSION_SECRET', SECRET)
    const page = await middleware(req('/dashboard?x=1'))
    expect(page.status).toBe(307)
    expect(page.headers.get('location')).toContain('/entrar?next=%2Fdashboard%3Fx%3D1')
    const a = await middleware(req('/api/snapshot'))
    expect(a.status).toBe(401)
    expect(((await a.json()) as { error: string }).error).toBeTruthy()
    // assinada só com o segredo (sem a senha) não vale: trocar a senha derruba as sessões
    expect((await middleware(req('/api/snapshot', await signSession(SECRET)))).status).toBe(401)
    const cfg = getAuthConfig()
    const t = await signSession(cfg.mode === 'protected' ? cfg.secret : '')
    expect((await middleware(req('/api/snapshot', t))).headers.get('x-middleware-next')).toBe('1')
    expect((await middleware(req('/dashboard', t))).headers.get('x-middleware-next')).toBe('1')
    expect((await middleware(req('/api/snapshot', t + 'x'))).status).toBe(401)
    for (const open of ['/entrar', '/api/gate', '/api/cron/sync', '/manifest.json', '/sw.js']) {
      expect((await middleware(req(open))).headers.get('x-middleware-next')).toBe('1')
    }
  })

  it('fora de produção sem senha: aberto', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('APP_PASSWORD', '')
    expect((await middleware(req('/api/snapshot'))).headers.get('x-middleware-next')).toBe('1')
  })
})

describe('limite de tentativas', () => {
  let db: Db
  beforeAll(async () => {
    db = await createTestDb()
  })

  it('5 erros em 15 minutos bloqueiam e o aviso diz quanto falta', async () => {
    const t0 = new Date('2026-12-15T12:00:00Z')
    for (let i = 0; i < MAX_FAILURES - 1; i++) await recordAttempt(db, '1.1.1.1', false, new Date(t0.getTime() + i * 60_000))
    expect((await getAttemptStatus(db, '1.1.1.1', new Date(t0.getTime() + 5 * 60_000))).blocked).toBe(false)
    await recordAttempt(db, '1.1.1.1', false, new Date(t0.getTime() + 4 * 60_000))
    const st = await getAttemptStatus(db, '1.1.1.1', new Date(t0.getTime() + 5 * 60_000))
    expect(st.blocked).toBe(true)
    // a falha mais antiga (t0) sai da janela 15 min depois: faltam 10 min
    expect(st.retryAfterS).toBe(10 * 60)
    expect(waitMessage(st.retryAfterS)).toBe('10 minutos')
    // passada a janela da primeira falha, libera
    expect((await getAttemptStatus(db, '1.1.1.1', new Date(t0.getTime() + WINDOW_MS + 1000))).blocked).toBe(false)
    // outro IP não é afetado
    expect((await getAttemptStatus(db, '2.2.2.2', new Date(t0.getTime() + 5 * 60_000))).blocked).toBe(false)
  })

  it('acertos não contam como erro', async () => {
    const now = new Date()
    for (let i = 0; i < 6; i++) await recordAttempt(db, '3.3.3.3', true, now)
    expect(await countRecentFailures(db, '3.3.3.3', now)).toBe(0)
    expect(waitMessage(1)).toBe('1 segundo')
    expect(waitMessage(90)).toBe('2 minutos')
  })
})
