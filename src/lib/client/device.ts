// Código deste aparelho, sorteado uma vez: serve para saber se a última escrita veio de outro.
const KEY = 'poupi-aparelho'
let memo = ''

export function deviceId(): string {
  if (memo) return memo
  try {
    memo = localStorage.getItem(KEY) ?? ''
    if (!/^[A-Za-z0-9-]{8,64}$/.test(memo)) {
      memo = crypto.randomUUID()
      localStorage.setItem(KEY, memo)
    }
  } catch {
    memo ||= crypto.randomUUID()
  }
  return memo
}
