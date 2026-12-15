import { NextResponse } from 'next/server'
import { SESSION_COOKIE, getAuthConfig } from '@/lib/server/auth'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Apaga o cookie de sessão (e anota a saída quando há senha configurada).
export const POST = api(async (req, { db }) => {
  if (getAuthConfig().mode === 'protected') {
    await recordChange(db, { action: 'saiu', entity: 'session', summary: 'Saída do app', device: deviceFromRequest(req) })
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
