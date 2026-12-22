// Código próprio de quem fala com o Poupi sem sessão (Atalho e widget do iPhone).
// O banco guarda só o hash; o código aparece uma vez, ao gerar.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const sha = (s: string) => createHash('sha256').update(s).digest()

export const newCode = () => `poupi-${randomBytes(24).toString('base64url')}`
export const hashOf = (code: string) => sha(code).toString('hex')

export function matches(code: string, hash: string): boolean {
  const saved = Buffer.from(hash, 'hex')
  const sent = sha(code)
  return saved.length === sent.length && timingSafeEqual(sent, saved)
}
