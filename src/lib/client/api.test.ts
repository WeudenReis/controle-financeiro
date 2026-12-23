import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => vi.unstubAllGlobals())
const answer = (fn: (url: string, init: RequestInit) => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(fn))

describe('pedidos ao servidor', () => {
  it('resposta cortada no meio vira erro, e não um dado vazio', async () => {
    answer(async () => new Response('{"id":"a","na', { status: 201 }))
    await expect(api.boards.create('Casa')).rejects.toThrow('incompleta')
  })

  it('gravação sem resposta desiste sozinha; leitura não', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('tempo', 'TimeoutError')))
    answer(async (_, init) => {
      init.signal?.throwIfAborted()
      return Response.json({ ok: true })
    })
    await expect(api.boards.create('Casa')).rejects.toThrow('demorou')
    await expect(api.push.get()).resolves.toEqual({ ok: true })
    vi.restoreAllMocks()
  })
})
