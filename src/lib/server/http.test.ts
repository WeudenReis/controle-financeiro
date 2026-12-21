import { describe, expect, it } from 'vitest'
import { DrizzleQueryError } from 'drizzle-orm'
import { logText } from './http'

describe('logText', () => {
  it('erro de consulta não leva os valores gravados para o log', () => {
    const cause = Object.assign(new Error('invalid byte sequence for encoding "UTF8": 0x00'), { code: '22021' })
    const t = logText(new DrizzleQueryError('update "notes" set "body" = $1', ['meu segredo'], cause))
    expect(t).toBe('consulta falhou: invalid byte sequence for encoding "UTF8": 0x00 (22021)')
  })
  it('outros erros seguem como estão', () => {
    expect(logText(new Error('sem conexão'))).toBe('sem conexão')
    expect(logText('x')).toBe('desconhecido')
  })
})
