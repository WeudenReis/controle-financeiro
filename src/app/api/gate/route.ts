import { NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE, SESSION_MAX_AGE_S, clientIp, getAuthConfig, safeEqual, signSession } from '@/lib/server/auth'
import { attemptLogin, waitMessage } from '@/lib/server/auth-attempts'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError, readBody } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bodySchema = z.object({ password: z.string({ error: 'Informe a senha.' }).min(1, { error: 'Informe a senha.' }).max(500) })

function limitReached(retryAfterS: number): NextResponse {
  return jsonError(
    429,
    `Muitas tentativas erradas. Tente de novo daqui a ${waitMessage(retryAfterS)}.`,
    { 'Retry-After': String(retryAfterS) },
  )
}

// Confere a senha e, se estiver certa, grava o cookie de sessão assinado.
export const POST = api(async (req, { db }) => {
  const cfg = getAuthConfig()
  if (cfg.mode === 'locked') return jsonError(503, cfg.reason)
  if (cfg.mode === 'open') return NextResponse.json({ ok: true })

  const ip = clientIp(req.headers)
  const { password } = await readBody(req, bodySchema)
  const attempt = await attemptLogin(db, ip, () => safeEqual(password, cfg.password))
  if (attempt.result === 'blocked') {
    // o dono precisa ver que alguém tentou entrar (uma linha por bloqueio, não por tentativa)
    if (attempt.justBlocked) {
      await recordChange(db, { action: 'bloqueou', entity: 'session', summary: '5 senhas erradas seguidas: entrada travada por 15 minutos', device: deviceFromRequest(req) })
    }
    return limitReached(attempt.retryAfterS)
  }
  if (attempt.result === 'wrong') return jsonError(401, 'Senha incorreta.')

  await recordChange(db, { action: 'entrou', entity: 'session', summary: 'Entrada no app', device: deviceFromRequest(req) })
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await signSession(cfg.secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_S,
  })
  return res
})
