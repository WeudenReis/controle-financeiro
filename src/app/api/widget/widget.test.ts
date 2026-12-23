import { runInNewContext } from 'node:vm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ActivityEntry, WidgetInfo } from '@/types/finance'
import { getAuthConfig, isPublicPath, signSession } from '@/lib/server/auth'
import { createTestDb, getDb, setDbForTests } from '@/lib/server/db/client'
import { getWidgetInfo } from '@/lib/server/widget/code'
import { drawable, widgetImage } from '@/lib/server/widget/image'
import type { WidgetData } from '@/lib/widget/data'
import { GET as atividade } from '../activity/route'
import { POST as sair } from '../gate/logout/route'
import { GET as rev } from '../rev/route'
import { DELETE as desligar, GET as ver, POST as gerar } from './route'
import { GET as imagem } from './image/route'
import { GET as previa } from './preview/route'

const none = { params: Promise.resolve({}) }
const SITE = 'https://poupi.exemplo'
const req = (method: string, path: string, headers: Record<string, string> = {}) => new Request(SITE + path, { method, headers })
const json = async <T,>(r: Response | Promise<Response>) => (await (await r).json()) as T
const info = async () => (await json<{ widget: WidgetInfo | null }>(ver(req('GET', '/api/widget'), none))).widget
const buscar = (code: string | null, q = '?familia=medium&tela=430x932') => imagem(req('GET', `/api/widget/image${q}`, code === null ? {} : { Authorization: `Bearer ${code}` }), none)
const novo = async () => {
  const { script } = await json<{ script: string }>(gerar(req('POST', '/api/widget'), none))
  return { script, code: /poupi-[\w-]{32}/.exec(script)![0] }
}
// largura e altura ficam no começo do PNG
const size = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)]

beforeAll(async () => {
  vi.stubEnv('APP_PASSWORD', 'senha-certa')
  vi.stubEnv('SESSION_SECRET', 's'.repeat(40))
  setDbForTests(await createTestDb())
})
afterAll(() => {
  setDbForTests(null)
  vi.unstubAllEnvs()
})

describe('widget do iPhone', () => {
  it('sem sessão só a imagem responde, e ela exige o código', async () => {
    expect(['/api/widget/image', '/api/widget', '/api/widget/preview', '/api/widget/image/x'].map(isPublicPath)).toEqual([true, false, false, false])
    expect((await gerar(req('POST', '/api/widget'), none)).status).toBe(401)
    expect((await previa(req('GET', '/api/widget/preview'), none)).status).toBe(401)
    for (const c of [null, '', 'poupi-errado', 'x'.repeat(5000)]) expect((await buscar(c)).status).toBe(401)
    vi.stubEnv('APP_PASSWORD', '')
  })

  it('com o código certo devolve a imagem no tamanho da tela, sem deixar cópia no caminho', async () => {
    const { code } = await novo()
    expect(JSON.stringify(await info())).not.toMatch(/poupi-|hash/)
    for (const [q, w, h] of [['?familia=small&tela=430x932', 510, 510], ['?familia=medium&tela=430x932', 1092, 510], ['?familia=large&tela=393x852', 1014, 1062], ['?familia=outra', 1092, 510]] as const) {
      const r = await buscar(code, q)
      expect(r.status).toBe(200)
      expect(r.headers.get('content-type')).toBe('image/png')
      expect(r.headers.get('cache-control')).toContain('no-store')
      expect(size(Buffer.from(await r.arrayBuffer()))).toEqual([w, h])
    }
  })

  it('o código do Atalho não abre o widget, e o do widget não vai para a Atividade', async () => {
    const { code } = await novo()
    const { hashOf, newCode } = await import('@/lib/server/access-code')
    const { appMeta } = await import('@/lib/server/db/schema')
    const outro = newCode()
    await (await getDb()).insert(appMeta).values({ key: 'shortcut', value: { hash: hashOf(outro), wallet_id: 'x', created_at: '', seen_at: null, last: null } })
    expect((await buscar(outro)).status).toBe(401)
    const log = await json<{ entries: ActivityEntry[] }>(atividade(req('GET', '/api/activity'), none))
    expect(JSON.stringify(log)).not.toContain(code)
  })

  it('o primeiro contato avisa a tela aberta; os seguintes não mexem em nada', async () => {
    const { code } = await novo()
    const agora = () => json<{ rev: number }>(rev(req('GET', '/api/rev'), none)).then((r) => r.rev)
    const antes = await agora()
    expect((await info())!.seen_at).toBeNull()
    await buscar(code)
    expect((await info())!.seen_at).not.toBeNull()
    expect(await agora()).toBe(antes + 1)
    await buscar(code)
    expect(await agora()).toBe(antes + 1)
  })

  it('gerar outro invalida o anterior; desligar corta o acesso', async () => {
    const a = await novo()
    const b = await novo()
    expect([(await buscar(a.code)).status, (await buscar(b.code)).status]).toEqual([401, 200])
    await desligar(req('DELETE', '/api/widget'), none)
    expect((await buscar(b.code)).status).toBe(401)
    expect(await info()).toBeNull()
  })
})

describe('perdeu o iPhone ou trocou a senha', () => {
  afterEach(() => vi.stubEnv('APP_PASSWORD', ''))

  it('sair de todos os aparelhos desliga o widget; sair só deste, não', async () => {
    vi.stubEnv('APP_PASSWORD', 'senha-certa')
    const cookie = async () => `poupi_session=${await signSession((getAuthConfig() as { secret: string }).secret)}`
    const comSessao = async (h = {}) => ({ Cookie: await cookie(), ...h })
    const criar = async () => /poupi-[\w-]{32}/.exec((await json<{ script: string }>(gerar(req('POST', '/api/widget', await comSessao()), none))).script)![0]
    const code = await criar()
    await sair(req('POST', '/api/gate/logout', await comSessao()), none)
    expect((await buscar(code)).status).toBe(200)
    // sem sessão ninguém desliga o widget do dono
    await sair(req('POST', '/api/gate/logout?all=1'), none)
    expect((await buscar(code)).status).toBe(200)
    await sair(req('POST', '/api/gate/logout?all=1', await comSessao()), none)
    expect((await buscar(code)).status).toBe(401)
  })

  it('trocar a senha desliga o widget, e Ajustes não diz que ele funciona', async () => {
    const { code } = await novo()
    expect((await buscar(code)).status).toBe(200)
    vi.stubEnv('APP_PASSWORD', 'senha-nova')
    expect((await buscar(code)).status).toBe(401)
    expect(await getWidgetInfo(await getDb())).toBeNull()
  })
})

describe('nomes no desenho', () => {
  const nomes = (label: string, name: string): WidgetData => ({
    today: null,
    account: 10,
    saved: 10,
    wallets: [{ label, amount: -1234.56 }, { label: 'Outra', amount: 5 }],
    sides: [{ moment: 'salario', payday: '2027-01-08', received: false, toPay: 10, limit: null, blocks: [{ key: 'a', cents: 1000, tone: 'open' }] }],
    bills: [{ id: '1', name, payday: '2027-01-08', amount: 10 }],
  })

  it('tira o que a fonte não tem e mantém acento', () => {
    expect(['Aluguel 🏠', 'Pão & Cia, 1º mês (50%)', 'Casa Жук', '👨‍👩‍👧', 'Luz  ½'].map(drawable)).toEqual(['Aluguel', 'Pão & Cia, 1º mês (50%)', 'Casa', '', 'Luz'])
  })

  it('emoji, outro alfabeto e nome comprido não buscam nada na internet', async () => {
    const rede = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('sem rede'))
    for (const n of ['Aluguel 🏠', '日本 👍', 'Vale alimentação e refeição da empresa X']) {
      const r = await widgetImage(nomes(n, n), 'large', '375x812')
      expect(size(Buffer.from(await r.arrayBuffer()))).toEqual([987, 1035])
    }
    expect(rede.mock.calls.filter(([u]) => /^https?:/.test(String(u)))).toEqual([])
    rede.mockRestore()
  })
})

// O script que ele cola roda aqui com um Scriptable de mentira, falando com as rotas de verdade.
describe('script do Scriptable', () => {
  interface Mundo {
    familia: string | null
    offline?: boolean
    disco: Map<string, { dados: Buffer; em: number }>
  }
  async function rodar(script: string, m: Mundo) {
    const visto = { textos: [] as string[], imagens: [] as Buffer[], publicado: false, previa: false, url: '', fim: false, pedido: '' }
    class ListWidget {
      backgroundColor: unknown
      refreshAfterDate: unknown
      set url(u: string) {
        visto.url = u
      }
      setPadding() {}
      addText(t: string) {
        visto.textos.push(t)
        return {}
      }
      addImage(i: { dados: Buffer }) {
        visto.imagens.push(i.dados)
        return {}
      }
      async presentMedium() {
        visto.previa = true
      }
    }
    class Pedido {
      headers: Record<string, string> = {}
      timeoutInterval = 60
      response = { statusCode: 0 }
      constructor(public url: string) {}
      async load() {
        visto.pedido = this.url
        if (m.offline) throw new Error('sem internet')
        const r = await imagem(new Request(this.url, { headers: this.headers }), none)
        this.response.statusCode = r.status
        return Buffer.from(await r.arrayBuffer())
      }
    }
    const mundo = {
      config: { widgetFamily: m.familia, runsInWidget: m.familia !== null },
      ListWidget,
      Request: Pedido,
      Color: class {},
      Font: { mediumSystemFont: () => ({}) },
      Device: { screenSize: () => ({ width: 430, height: 932 }) },
      Image: { fromData: (d: Buffer) => (d.subarray(1, 4).toString() === 'PNG' ? { dados: d } : null) },
      FileManager: {
        local: () => ({
          cacheDirectory: () => '/cache',
          joinPath: (a: string, b: string) => `${a}/${b}`,
          fileExists: (p: string) => m.disco.has(p),
          write: (p: string, dados: Buffer) => void m.disco.set(p, { dados, em: Date.now() }),
          remove: (p: string) => void m.disco.delete(p),
          readImage: (p: string) => ({ dados: m.disco.get(p)!.dados }),
          modificationDate: (p: string) => new Date(m.disco.get(p)!.em),
        }),
      },
      Script: { setWidget: () => (visto.publicado = true), complete: () => (visto.fim = true) },
    }
    // o Scriptable aceita await solto no arquivo
    await runInNewContext(`(async () => {${script}\n})()`, mundo)
    return visto
  }

  it('na tela de início mostra o desenho do tamanho escolhido e guarda uma cópia', async () => {
    const { script } = await novo()
    const disco: Mundo['disco'] = new Map()
    for (const [familia, w, h] of [['small', 510, 510], ['medium', 1092, 510], ['large', 1092, 1146]] as const) {
      const v = await rodar(script, { familia, disco })
      expect(v).toMatchObject({ textos: [], publicado: true, previa: false, fim: true, url: `${SITE}/dashboard` })
      expect(size(v.imagens[0])).toEqual([w, h])
      expect(v.pedido).not.toContain('poupi-')
    }
    expect(disco.size).toBe(3)
    // aberto no app, mostra a prévia
    expect(await rodar(script, { familia: null, disco })).toMatchObject({ previa: true, publicado: false })
  })

  it('sem internet usa a cópia de até um dia; sem cópia ou velha, avisa', async () => {
    const { script } = await novo()
    const disco: Mundo['disco'] = new Map()
    expect((await rodar(script, { familia: 'small', offline: true, disco })).textos).toEqual(['Sem conexão com o Poupi.'])
    await rodar(script, { familia: 'small', disco })
    expect((await rodar(script, { familia: 'small', offline: true, disco })).imagens).toHaveLength(1)
    for (const x of Array.from(disco.values())) x.em -= 25 * 3600_000
    expect(await rodar(script, { familia: 'small', offline: true, disco })).toMatchObject({ imagens: [], textos: ['Sem conexão com o Poupi.'], publicado: true })
  })

  it('desligado no Poupi: some a cópia e explica o que fazer', async () => {
    const { script } = await novo()
    const disco: Mundo['disco'] = new Map()
    await rodar(script, { familia: 'medium', disco })
    await desligar(req('DELETE', '/api/widget'), none)
    const v = await rodar(script, { familia: 'medium', disco })
    expect(v.textos).toEqual(['Widget desligado. Coloque de novo em Ajustes, no Poupi.'])
    expect([v.imagens.length, disco.size, v.publicado]).toEqual([0, 0, true])
  })
})
