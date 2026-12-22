// Ajudantes das rotas da API: resposta de erro padrão, conferência de Origin e leitura do corpo.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE, cookieValue, getAuthConfig, isPublicPath, verifySession } from './auth'
import { getDb, type Db } from './db/client'
import { isRevoked } from './sessions'

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export function jsonError(status: number, message: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ error: message }, { status, headers })
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Recusa (403) quando o cabeçalho Origin existe e não bate com o host da requisição.
// Sem Origin (curl, cron, servidor a servidor) passa: o que protege é a sessão.
export function originError(req: Request): NextResponse | null {
  if (!MUTATING.has(req.method.toUpperCase())) return null
  const origin = req.headers.get('origin')
  if (origin === null) return null
  const host = req.headers.get('x-forwarded-host')?.split(',')[0].trim() || req.headers.get('host') || new URL(req.url).host
  let originHost = ''
  try {
    originHost = new URL(origin).host
  } catch {
    originHost = ''
  }
  if (!originHost || originHost !== host) return jsonError(403, 'Origem não permitida.')
  return null
}

// Endereço público do app nesta requisição (vai nos links das notificações).
export function siteOf(req: Request): string {
  const url = new URL(req.url)
  const host = req.headers.get('x-forwarded-host')?.split(',')[0].trim() || req.headers.get('host') || url.host
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.slice(0, -1)
  return `${proto === 'https' ? 'https' : 'http'}://${host}`
}

export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
}

// Valida o corpo JSON com Zod; erro vira 400 com mensagem em português.
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    throw new HttpError(400, 'Corpo da requisição inválido: envie um JSON.')
  }
  return parse(schema, raw)
}

// Corpo opcional: vazio vale como {}; presente precisa ser JSON válido.
export async function readOptionalBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  const text = await req.text()
  if (!text.trim()) return parse(schema, {})
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'Corpo da requisição inválido: envie um JSON.')
  }
  return parse(schema, raw)
}

export function parse<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const r = schema.safeParse(raw)
  if (r.success) return r.data
  const issue = r.error.issues[0]
  const field = issue.path.length > 0 ? issue.path.join('.') : ''
  throw new HttpError(400, field ? `Dados inválidos em "${field}": ${issue.message}` : `Dados inválidos: ${issue.message}`)
}

export interface ApiContext<P> {
  params: P
  db: Db
}

// Segunda barreira: o middleware já exige a sessão, mas um desvio dele não pode abrir o extrato.
async function sessionError(req: Request, db: Db): Promise<Response | null> {
  const cfg = getAuthConfig()
  if (cfg.mode === 'open' || isPublicPath(new URL(req.url).pathname)) return null
  if (cfg.mode === 'locked') return jsonError(503, cfg.reason)
  const session = await verifySession(cookieValue(req.headers, SESSION_COOKIE), cfg.secret)
  if (session && !(await isRevoked(db, session.iat))) return null
  return jsonError(401, 'Sessão inválida ou vencida. Entre de novo.')
}

// Envolve o handler de uma rota: confere Origin (só nas que alteram dados), abre o banco,
// resolve os parâmetros e converte erros em { error } com o status certo.
// Só o texto do erro vai para o log. O erro do Drizzle traz a consulta com os valores gravados (dinheiro, notas):
// dele sai apenas a causa, que é a mensagem do banco.
export function logText(err: unknown): string {
  if (!(err instanceof Error)) return 'desconhecido'
  if (!/^Failed query:/.test(err.message)) return err.message
  const cause = err.cause as { message?: unknown; code?: unknown } | undefined
  return `consulta falhou: ${typeof cause?.message === 'string' ? cause.message : 'sem detalhe'}${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`
}

export function api<P = Record<string, never>>(
  handler: (req: Request, ctx: ApiContext<P>) => Promise<Response>,
) {
  return async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    const badOrigin = originError(req)
    if (badOrigin) return badOrigin
    try {
      const db = await getDb()
      const noSession = await sessionError(req, db)
      if (noSession) return noSession
      const params = await ctx.params
      return await handler(req, { params, db })
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.status, err.message)
      // erro da Pluggy (mensagem já vem em português): 502, ou 409 quando o banco pede reconexão
      if (err instanceof Error && err.name === 'PluggyError') {
        const reconnect = (err as Error & { needsReconnection?: boolean }).needsReconnection === true
        return NextResponse.json({ error: err.message, ...(reconnect ? { needsReconnection: true } : {}) }, { status: reconnect ? 409 : 502 })
      }
      console.error('Erro na API:', logText(err))
      return jsonError(500, 'Erro interno. Tente de novo em instantes.')
    }
  }
}

// id de rota precisa ser uuid; senão é 404 (e não erro do Postgres)
export function idParam(params: { id: string }): string {
  if (!isUuid(params.id)) throw new HttpError(404, 'Não encontrado.')
  return params.id
}
