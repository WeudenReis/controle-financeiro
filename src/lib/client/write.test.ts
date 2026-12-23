import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createWriter } from './write'

type List = { rows: { id: string; v: number }[] }
const cache = SWRConfig.defaultValue.cache
const shown = (key: string) => (cache.get(key)?.data as List | undefined)?.rows.map((r) => `${r.id}=${r.v}`).join(' ')

function defer<T>() {
  let ok!: (v: T) => void
  let bad!: (e: Error) => void
  const promise = new Promise<T>((a, b) => {
    ok = a
    bad = b
  })
  return { promise, ok, bad }
}

let n = 0
let key = ''
let write: ReturnType<typeof createWriter<List>>
beforeEach(() => {
  key = `/lista-${n++}`
  cache.set(key, { data: { rows: [{ id: 'a', v: 1 }] } })
  write = createWriter<List>(key, 'ainda carregando')
})

const add = (tmp: string, v: number, request: Promise<{ id: string; v: number }>) =>
  write({
    optimistic: (s) => ({ rows: [...s.rows, { id: tmp, v }] }),
    request: () => request,
    commit: (s, r) => ({ rows: s.rows.map((x) => (x.id === tmp ? r : x)) }),
  })

describe('escrita otimista', () => {
  it('aparece na hora e vira o que o servidor devolveu, sem sumir', async () => {
    const d = defer<{ id: string; v: number }>()
    const done = add('tmp', 2, d.promise)
    expect(shown(key)).toBe('a=1 tmp=2')
    d.ok({ id: 'b', v: 2 })
    await expect(done).resolves.toEqual({ id: 'b', v: 2 })
    expect(shown(key)).toBe('a=1 b=2')
  })

  it('duas seguidas: a segunda não apaga a primeira, em qualquer ordem de resposta', async () => {
    for (const order of [[0, 1], [1, 0]]) {
      cache.set(key, { data: { rows: [{ id: 'a', v: 1 }] } })
      const d = [defer<{ id: string; v: number }>(), defer<{ id: string; v: number }>()]
      const both = [add('t0', 2, d[0].promise), add('t1', 3, d[1].promise)]
      expect(shown(key)).toBe('a=1 t0=2 t1=3')
      d[order[0]].ok({ id: `r${order[0]}`, v: order[0] + 2 })
      await new Promise((r) => setTimeout(r, 5))
      // a outra ainda está a caminho: as duas continuam na tela
      expect(shown(key)?.split(' ')).toHaveLength(3)
      d[order[1]].ok({ id: `r${order[1]}`, v: order[1] + 2 })
      await Promise.all(both)
      expect(shown(key)).toBe('a=1 r0=2 r1=3')
    }
  })

  it('a que falha volta atrás e a outra fica', async () => {
    const d = [defer<{ id: string; v: number }>(), defer<{ id: string; v: number }>()]
    const first = add('t0', 2, d[0].promise)
    const second = add('t1', 3, d[1].promise)
    d[0].bad(new Error('caiu'))
    await expect(first).rejects.toThrow('caiu')
    d[1].ok({ id: 'r1', v: 3 })
    await second
    expect(shown(key)).toBe('a=1 r1=3')
    const alone = add('t2', 9, Promise.reject(new Error('caiu')))
    await expect(alone).rejects.toThrow('caiu')
    expect(shown(key)).toBe('a=1 r1=3')
  })

  it('gravar logo depois de uma falha não traz a falha de volta', async () => {
    const again = add('t0', 2, Promise.reject(new Error('caiu'))).catch(() => add('t1', 3, Promise.resolve({ id: 'r1', v: 3 })))
    await again
    expect(shown(key)).toBe('a=1 r1=3')
  })

  it('uma presa não segura as outras para sempre', async () => {
    vi.useFakeTimers()
    try {
      void add('t0', 2, new Promise(() => undefined))
      const second = add('t1', 3, Promise.resolve({ id: 'r1', v: 3 }))
      await vi.advanceTimersByTimeAsync(9000)
      await second
      expect(shown(key)).toBe('a=1 t0=2 r1=3')
    } finally {
      vi.useRealTimers()
    }
  })

  it('quem gravou não espera pela outra, e a recusada sai da tela na hora', async () => {
    const slow = defer<{ id: string; v: number }>()
    const first = add('t0', 2, slow.promise)
    await expect(add('t1', 3, Promise.resolve({ id: 'r1', v: 3 }))).resolves.toEqual({ id: 'r1', v: 3 })
    await expect(add('t2', 9, Promise.reject(new Error('recusada')))).rejects.toThrow('recusada')
    expect(shown(key)).toBe('a=1 t0=2 r1=3')
    slow.ok({ id: 'r0', v: 2 })
    await first
    await vi.waitFor(() => expect(shown(key)).toBe('a=1 r0=2 r1=3'))
  })

  it('resposta que a tela não sabe usar não trava as próximas', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken = (tmp: string) =>
      write({
        optimistic: (s) => ({ rows: [...s.rows, { id: tmp, v: 2 }] }),
        request: async () => null as unknown as { id: string },
        commit: (s, r) => ({ rows: s.rows.map((x) => (x.id === tmp ? { id: r.id, v: 2 } : x)) }),
      })
    await Promise.all([broken('t0'), add('t1', 3, Promise.resolve({ id: 'r1', v: 3 }))])
    expect(shown(key)).toBe('a=1 t0=2 r1=3')
    await broken('t2')
    await add('t3', 4, Promise.resolve({ id: 'r3', v: 4 }))
    expect(shown(key)).toBe('a=1 t0=2 r1=3 t2=2 r3=4')
    expect(quiet).toHaveBeenCalled()
    quiet.mockRestore()
  })

  it('sem os dados ainda, avisa e não manda nada', async () => {
    const send = vi.fn(async () => 1)
    const blank = createWriter<List>('/vazia', 'ainda carregando')
    await expect(blank({ request: send })).rejects.toThrow('ainda carregando')
    expect(send).not.toHaveBeenCalled()
  })
})
