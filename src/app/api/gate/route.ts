import { NextResponse } from 'next/server'

async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

// Valida a senha do portão e, se correta, grava o cookie de acesso.
export async function POST(req: Request) {
  const password = process.env.APP_PASSWORD
  if (!password) {
    // gate desativado — nada a validar
    return NextResponse.json({ ok: true })
  }

  const body = await req.json().catch(() => ({}))
  if (String(body?.password || '') !== password) {
    return NextResponse.json({ error: 'Senha incorreta.' }, { status: 401 })
  }

  const token = await sha256hex(password)
  const res = NextResponse.json({ ok: true })
  res.cookies.set('poupi_gate', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 dias
  })
  return res
}
