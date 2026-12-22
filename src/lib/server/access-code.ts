// Código próprio de quem fala com o Poupi sem sessão (Atalho e widget do iPhone).
// O banco guarda só o hash; o código aparece uma vez, ao gerar.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { getAuthConfig } from './auth'

const sha = (s: string) => createHash('sha256').update(s).digest()

export const newCode = () => `poupi-${randomBytes(24).toString('base64url')}`
export const hashOf = (code: string) => sha(code).toString('hex')

export function matches(code: string, hash: string): boolean {
  const saved = Buffer.from(hash, 'hex')
  const sent = sha(code)
  return saved.length === sent.length && timingSafeEqual(sent, saved)
}

// Muda quando a senha muda: o que foi ligado com a senha antiga deixa de valer.
export function lockNow(): string {
  const cfg = getAuthConfig()
  return hashOf(cfg.mode === 'protected' ? cfg.secret : cfg.mode)
}

// Bearer do cabeçalho igual ao segredo; pelo hash, para o tempo da comparação não contar nada.
export function bearerIs(req: Request, secret: string): boolean {
  const header = req.headers.get('authorization') || ''
  return !!secret && header.startsWith('Bearer ') && timingSafeEqual(sha(header.slice(7)), sha(secret))
}
