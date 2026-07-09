import { NextResponse, type NextRequest } from 'next/server'

// SHA-256 em hex (Web Crypto — funciona no edge do middleware)
async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

// Portão por senha para o app publicado. Como o app não tem login e carrega os
// bancos do dono, sem isso qualquer visitante veria os dados financeiros.
// O gate só liga quando APP_PASSWORD está definido (em produção/Vercel); em dev,
// sem a variável, fica desativado.
export async function middleware(request: NextRequest) {
  const password = process.env.APP_PASSWORD
  if (!password) return NextResponse.next() // gate desativado

  const { pathname } = request.nextUrl
  // libera a própria tela de senha, a rota que valida, e assets públicos
  if (pathname.startsWith('/entrar') || pathname.startsWith('/api/gate') || pathname === '/manifest.json') {
    return NextResponse.next()
  }

  const cookie = request.cookies.get('poupi_gate')?.value
  const expected = await sha256hex(password)
  if (cookie === expected) return NextResponse.next()

  const url = request.nextUrl.clone()
  url.pathname = '/entrar'
  url.searchParams.set('next', pathname)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
