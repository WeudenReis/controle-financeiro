import { NextResponse } from 'next/server'
import { SESSION_COOKIE, cookieValue, getAuthConfig, verifySession } from '@/lib/server/auth'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api } from '@/lib/server/http'
import { removeAllDevices } from '@/lib/server/push'
import { revokeAllSessions } from '@/lib/server/sessions'
import { removeWidget } from '@/lib/server/widget/code'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Apaga o cookie de sessão. Só anota a saída se havia sessão de verdade: a rota é pública, e
// chamadas anônimas não podem encher o registro nem acordar os aparelhos do dono.
export const POST = api(async (req, { db }) => {
  const cfg = getAuthConfig()
  if (cfg.mode === 'protected' && (await verifySession(cookieValue(req.headers, SESSION_COOKIE), cfg.secret))) {
    const all = new URL(req.url).searchParams.get('all') === '1'
    if (all) {
      await revokeAllSessions(db)
      // iPhone perdido: o widget também mostra saldo
      await removeWidget(db)
      // e o texto dos lembretes chegaria na tela bloqueada
      await removeAllDevices(db)
    }
    await recordChange(db, { action: 'saiu', entity: 'session', summary: all ? 'Saída de todos os aparelhos' : 'Saída do app', device: deviceFromRequest(req) })
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return res
})
