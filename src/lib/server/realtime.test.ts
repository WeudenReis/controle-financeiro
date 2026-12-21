import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRealtimeConfig, notifyChange, notifyNote, subscribe, subscribeNotes } from './realtime'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('emissor local', () => {
  it('entrega a todos os assinantes e para de entregar depois de cancelar', async () => {
    const a = vi.fn()
    const b = vi.fn()
    const offA = subscribe(a)
    const offB = subscribe(b)
    await notifyChange(5)
    expect(a).toHaveBeenCalledWith(5)
    expect(b).toHaveBeenCalledWith(5)
    offA()
    await notifyChange(6)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenLastCalledWith(6)
    offB()
    await notifyChange(7)
    expect(b).toHaveBeenCalledTimes(2)
  })

  it('assinante que quebra não impede os outros nem lança erro', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bom = vi.fn()
    const off1 = subscribe(() => {
      throw new Error('quebrou')
    })
    const off2 = subscribe(bom)
    await expect(notifyChange(1)).resolves.toBeUndefined()
    expect(bom).toHaveBeenCalledWith(1)
    expect(spy).toHaveBeenCalled()
    off1()
    off2()
  })

  it('o emissor fica em globalThis (sobrevive ao recarregamento do módulo)', async () => {
    const fn = vi.fn()
    const off = subscribe(fn)
    vi.resetModules()
    const novo = await import('./realtime')
    await novo.notifyChange(9)
    expect(fn).toHaveBeenCalledWith(9)
    off()
  })
})

describe('aviso de nota', () => {
  it('sai em canal próprio, sem mexer no aviso geral', async () => {
    const nota = vi.fn()
    const geral = vi.fn()
    const off = [subscribeNotes(nota), subscribe(geral)]
    await notifyNote({ id: 'n1', version: 3, by: 'pc' })
    expect(nota).toHaveBeenCalledWith({ id: 'n1', version: 3, by: 'pc' })
    expect(geral).not.toHaveBeenCalled()
    off.forEach((f) => f())
  })
})

describe('getRealtimeConfig', () => {
  const secret = 's'.repeat(40)
  it('sem variáveis do Supabase é null (vale o SSE)', () => {
    vi.stubEnv('SUPABASE_URL', '')
    vi.stubEnv('SUPABASE_ANON_KEY', '')
    vi.stubEnv('SESSION_SECRET', secret)
    expect(getRealtimeConfig()).toBeNull()
  })

  it('com URL e chave pública devolve o canal derivado do SESSION_SECRET (40 hex)', () => {
    vi.stubEnv('SUPABASE_URL', 'https://abc.supabase.co/')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-publica')
    vi.stubEnv('SESSION_SECRET', secret)
    const cfg = getRealtimeConfig()!
    const esperado = 'poupi-' + createHmac('sha256', secret).update('realtime-channel').digest('hex').slice(0, 40)
    expect(cfg).toEqual({ url: 'https://abc.supabase.co', key: 'anon-publica', channel: esperado })
    expect(cfg.channel).toMatch(/^poupi-[0-9a-f]{40}$/)
    vi.stubEnv('SESSION_SECRET', 'outro-segredo-bem-diferente-do-primeiro-1')
    expect(getRealtimeConfig()!.channel).not.toBe(esperado)
  })

  it('sem SESSION_SECRET não há como derivar o canal: null', () => {
    vi.stubEnv('SUPABASE_URL', 'https://abc.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SESSION_SECRET', '')
    expect(getRealtimeConfig()).toBeNull()
  })

  it('o segredo da sessão nunca aparece na config do navegador', () => {
    vi.stubEnv('SUPABASE_URL', 'https://abc.supabase.co')
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
    vi.stubEnv('SESSION_SECRET', secret)
    expect(JSON.stringify(getRealtimeConfig())).not.toContain(secret)
  })
})

describe('publicação no Supabase Realtime (servidor local no lugar do Supabase)', () => {
  interface Visto {
    method?: string
    url?: string
    headers: http.IncomingHttpHeaders
    body: string
  }
  let visto: Visto[]
  let server: http.Server
  let port: number
  let modo: 'ok' | '500' | 'mudo'
  const pendentes = new Set<http.ServerResponse>()

  beforeEach(async () => {
    visto = []
    modo = 'ok'
    server = http.createServer((req, res) => {
      const partes: Buffer[] = []
      req.on('data', c => partes.push(c))
      req.on('end', () => {
        visto.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(partes).toString('utf8') })
        if (modo === 'mudo') {
          pendentes.add(res) // nunca responde
          return
        }
        res.writeHead(modo === '500' ? 500 : 202)
        res.end()
      })
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()))
    port = (server.address() as AddressInfo).port
    vi.stubEnv('SUPABASE_URL', `http://127.0.0.1:${port}`)
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-publica')
    vi.stubEnv('SESSION_SECRET', 'k'.repeat(40))
  })
  afterEach(async () => {
    pendentes.forEach(r => r.destroy())
    pendentes.clear()
    server.closeAllConnections()
    await new Promise<void>(r => server.close(() => r()))
  })

  it('publica o evento rev no canal, com payload só { rev }', async () => {
    await notifyChange(42)
    expect(visto).toHaveLength(1)
    const v = visto[0]
    expect(v.method).toBe('POST')
    expect(v.url).toBe('/realtime/v1/api/broadcast')
    expect(v.headers.apikey).toBe('anon-publica')
    expect(v.headers.authorization).toBe('Bearer anon-publica')
    expect(v.headers['content-type']).toMatch(/application\/json/)
    const canal = getRealtimeConfig()!.channel
    expect(JSON.parse(v.body)).toEqual({ messages: [{ topic: canal, event: 'rev', payload: { rev: 42 } }] })
  })

  it('sem a chave pública não publica (só o emissor local)', async () => {
    vi.stubEnv('SUPABASE_ANON_KEY', '')
    const fn = vi.fn()
    const off = subscribe(fn)
    await notifyChange(3)
    off()
    expect(visto).toHaveLength(0)
    expect(fn).toHaveBeenCalledWith(3)
  })

  it('servidor respondendo 500 não lança erro e só vai para o console', async () => {
    modo = '500'
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fn = vi.fn()
    const off = subscribe(fn)
    await expect(notifyChange(8)).resolves.toBeUndefined()
    off()
    expect(fn).toHaveBeenCalledWith(8)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(String(spy.mock.calls[0].join(' '))).toContain('HTTP 500')
    expect(String(spy.mock.calls[0].join(' '))).not.toContain('servico-secreta')
  })

  it('servidor que não responde: desiste em cerca de 2 s e não lança erro', async () => {
    modo = 'mudo'
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const t0 = Date.now()
    await expect(notifyChange(9)).resolves.toBeUndefined()
    const gasto = Date.now() - t0
    expect(gasto).toBeGreaterThanOrEqual(1800)
    expect(gasto).toBeLessThan(4000)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('servidor fora do ar (conexão recusada) não lança erro', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:1')
    await expect(notifyChange(10)).resolves.toBeUndefined()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
