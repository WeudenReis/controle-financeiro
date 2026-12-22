// Acesso por senha + sessão assinada. Este arquivo roda no middleware (edge): só Web Crypto,
// nada de banco nem de módulos do Node. O limite de tentativas (que usa o banco) fica em
// auth-attempts.ts.
export const SESSION_COOKIE = 'poupi_session'
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30 // 30 dias
export const MIN_SECRET_LENGTH = 32

type Env = Record<string, string | undefined>

export type AuthConfig =
  // sem senha configurada fora de produção: tudo aberto (como era antes)
  | { mode: 'open' }
  // senha e segredo corretos: exige sessão
  | { mode: 'protected'; password: string; secret: string }
  // configuração faltando: tudo bloqueado (nunca abre por engano)
  | { mode: 'locked'; reason: string }

export const LOCKED_MESSAGE = 'O acesso está bloqueado: faltam APP_PASSWORD e SESSION_SECRET (com 32 ou mais caracteres) no servidor.'

export function getAuthConfig(env: Env = process.env): AuthConfig {
  const password = env.APP_PASSWORD || ''
  const secret = env.SESSION_SECRET || ''
  const production = env.NODE_ENV === 'production'
  if (!password) {
    if (production) return { mode: 'locked', reason: LOCKED_MESSAGE }
    return { mode: 'open' }
  }
  if (secret.length < MIN_SECRET_LENGTH) return { mode: 'locked', reason: LOCKED_MESSAGE }
  // a senha entra na chave de assinatura: trocar a senha derruba todas as sessões abertas
  return { mode: 'protected', password, secret: `${secret}\n${password}` }
}

const enc = new TextEncoder()

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  try {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

function hmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}

// Lê um cookie do cabeçalho (nas rotas, que recebem o Request comum)
export function cookieValue(headers: Headers, name: string): string | null {
  for (const part of (headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}

export interface SessionPayload {
  iat: number
  exp: number
}

// token = base64url(json do payload) + '.' + base64url(HMAC-SHA256(payload_b64))
export async function signSession(secret: string, nowMs: number = Date.now()): Promise<string> {
  const iat = Math.floor(nowMs / 1000)
  const payload: SessionPayload = { iat, exp: iat + SESSION_MAX_AGE_S }
  const body = toBase64Url(enc.encode(JSON.stringify(payload)))
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(sig))}`
}

// Devolve o payload se a assinatura bate e a sessão não venceu; senão null.
// crypto.subtle.verify compara em tempo constante.
export async function verifySession(
  token: string | undefined | null,
  secret: string,
  nowMs: number = Date.now(),
): Promise<SessionPayload | null> {
  if (!token || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [body, sigPart] = parts
  const sig = fromBase64Url(sigPart)
  if (!sig) return null
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), sig as BufferSource, enc.encode(body))
  if (!ok) return null
  const raw = fromBase64Url(body)
  if (!raw) return null
  try {
    const p = JSON.parse(new TextDecoder().decode(raw)) as Partial<SessionPayload>
    if (typeof p.iat !== 'number' || typeof p.exp !== 'number') return null
    if (p.exp * 1000 <= nowMs) return null
    return { iat: p.iat, exp: p.exp }
  } catch {
    return null
  }
}

// Compara duas senhas em tempo constante: compara os SHA-256 de cada uma, byte a byte, sem parar no primeiro erro.
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  const x = new Uint8Array(da)
  const y = new Uint8Array(db)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

// IP de quem chamou: primeiro endereço de x-forwarded-for, depois x-real-ip.
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for')
  const first = xff ? xff.split(',')[0].trim() : ''
  return first || headers.get('x-real-ip')?.trim() || 'desconhecido'
}

// Rotas e arquivos liberados sem sessão (a própria tela de senha, o login, o cron que confere
// o próprio segredo, e o que o navegador precisa antes de logar).
export function isPublicPath(pathname: string): boolean {
  if (pathname === '/entrar' || pathname.startsWith('/entrar/')) return true
  if (pathname === '/api/gate' || pathname.startsWith('/api/gate/')) return true
  if (pathname === '/api/cron/sync') return true
  // o relógio do banco (de minuto em minuto) também confere o próprio segredo
  if (pathname === '/api/cron/reminders') return true
  // o Atalho do iPhone não tem sessão: confere o próprio código e só registra compra
  if (pathname === '/api/shortcut/purchase') return true
  // o widget do iPhone também não tem sessão: confere o próprio código e só devolve o desenho
  if (pathname === '/api/widget/image') return true
  if (pathname === '/manifest.json' || pathname === '/sw.js' || pathname === '/offline.html' || pathname === '/favicon.ico') return true
  if (pathname.startsWith('/_next/')) return true
  if (pathname.startsWith('/icons/') || pathname === '/apple-touch-icon.png') return true
  return false
}
