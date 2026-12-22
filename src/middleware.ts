import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, getAuthConfig, isPublicPath, verifySession } from '@/lib/server/auth'

// Portão por senha do Poupi. Protege páginas E /api/*.
// - Produção sem APP_PASSWORD/SESSION_SECRET (32+ caracteres): tudo bloqueado (nunca abre).
// - Fora de produção sem APP_PASSWORD: aberto, como antes.
// - Com senha: exige o cookie de sessão assinado (poupi_session).
// Só Web Crypto aqui (roda no edge); o limite de tentativas fica na rota /api/gate.
export async function middleware(request: NextRequest) {
  const cfg = getAuthConfig()
  if (cfg.mode === 'open') return NextResponse.next()

  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith('/api/')

  if (cfg.mode === 'locked') {
    // a tela de senha e os arquivos estáticos continuam acessíveis para mostrar o aviso
    if (isPublicPath(pathname) && !pathname.startsWith('/api/cron/')) return NextResponse.next()
    if (isApi) return NextResponse.json({ error: cfg.reason }, { status: 503 })
    const url = request.nextUrl.clone()
    url.pathname = '/entrar'
    url.search = ''
    url.searchParams.set('aviso', 'config')
    return NextResponse.redirect(url)
  }

  if (isPublicPath(pathname)) return NextResponse.next()

  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value, cfg.secret)
  if (session) return NextResponse.next()

  if (isApi) return NextResponse.json({ error: 'Sessão inválida ou vencida. Entre de novo.' }, { status: 401 })

  const url = request.nextUrl.clone()
  url.pathname = '/entrar'
  url.search = ''
  url.searchParams.set('next', pathname + request.nextUrl.search)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
