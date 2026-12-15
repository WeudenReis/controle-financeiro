import { NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE, SESSION_MAX_AGE_S, clientIp, getAuthConfig, safeEqual, signSession } from '@/lib/server/auth'
import { getAttemptStatus, recordAttempt, waitMessage } from '@/lib/server/auth-attempts'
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
  const before = await getAttemptStatus(db, ip)
  if (before.blocked) return limitReached(before.retryAfterS)

  const { password } = await readBody(req, bodySchema)
  if (!(await safeEqual(password, cfg.password))) {
    await recordAttempt(db, ip, false)
    // a 5ª senha errada já fecha a porta
    const after = await getAttemptStatus(db, ip)
    if (after.blocked) return limitReached(after.retryAfterS)
    return jsonError(401, 'Senha incorreta.')
  }

  await recordAttempt(db, ip, true)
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
