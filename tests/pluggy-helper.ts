// Ajuda dos testes: sobe o Pluggy simulado em porta livre e aponta o app para ele.
import { criarPluggySimulado } from './pluggy-simulado.mjs'
import { vi } from 'vitest'
import { resetPluggyCache } from '@/lib/server/pluggy'

export type Simulado = ReturnType<typeof criarPluggySimulado>

export interface SimCtx {
  sim: Simulado
  port: number
  url: string
  // fala com a rota de controle do simulado
  control: (body?: Record<string, unknown>) => Promise<{ chamadas: Record<string, number>; total: number }>
  // zera o simulado e as variáveis de ambiente do app
  prepare: (env?: Record<string, string>) => Promise<void>
  close: () => Promise<void>
}

export async function startSim(): Promise<SimCtx> {
  const sim = criarPluggySimulado()
  const port = await sim.ouvir(0)
  const url = `http://127.0.0.1:${port}`
  const control: SimCtx['control'] = async body => {
    const r = await fetch(`${url}/_controle`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    return (await r.json()) as { chamadas: Record<string, number>; total: number }
  }
  const prepare: SimCtx['prepare'] = async env => {
    await control({ reset: true })
    sim.estado.tamanhoPagina = 200
    vi.unstubAllEnvs()
    vi.stubEnv('PLUGGY_API_URL', url)
    vi.stubEnv('PLUGGY_CLIENT_ID', 'simulado')
    vi.stubEnv('PLUGGY_CLIENT_SECRET', 'simulado')
    vi.stubEnv('PLUGGY_ITEM_IDS', 'item-nubank:Nubank,item-itau:Itaú')
    vi.stubEnv('PLUGGY_POLL_INTERVAL_MS', '10')
    vi.stubEnv('PLUGGY_WAIT_TIMEOUT_MS', '300')
    for (const [k, v] of Object.entries(env ?? {})) vi.stubEnv(k, v)
    resetPluggyCache()
  }
  return { sim, port, url, control, prepare, close: () => sim.fechar() }
}
