// Quando o banco foi lido pela última vez e quando será de novo. No Meu Pluggy (gratuito) a leitura é
// automática, a cada 24 h, e ninguém consegue adiantar: o app busca assim que ela acontece e, até lá,
// soma ao saldo o que o dono registrou à mão na conta.
import type { Account, BankItem, Transaction } from '@/types/finance'
import { diffDays, todayBR } from './dates'
import { fromCents, toCents } from './money'

const MIN = 60_000
const HOUR = 60 * MIN
export const READ_INTERVAL_MS = 24 * HOUR
// folga para a leitura terminar antes de o app ir buscar
export const READ_GRACE_MS = 2 * MIN
// leitura atrasada: continua tentando por esse tempo; depois volta ao ritmo normal de 6 h
export const READ_LATE_MS = 6 * HOUR
export const READ_RETRY_MS = 10 * MIN

// A hora da próxima leitura já passou e os dados novos ainda não foram buscados?
export function isReadDue(nextReadAt: string | null | undefined, now: number): boolean {
  if (!nextReadAt) return false
  const late = now - Date.parse(nextReadAt)
  return late >= READ_GRACE_MS && late <= READ_LATE_MS
}

// A leitura mais próxima entre os bancos (só as que ainda vão acontecer)
export function nextRead(banks: Pick<BankItem, 'next_read_at'>[], now: number): string | null {
  const list = banks.map((b) => b.next_read_at).filter((d): d is string => !!d && Date.parse(d) > now)
  return list.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null
}

// "hoje às 19h20", "amanhã às 8h05", "17/12 às 9h00"
export function whenLabel(iso: string, now: number): string {
  const d = new Date(iso)
  const [h, m] = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }).split(':')
  const hour = `${Number(h)}h${m}`
  const day = todayBR(d)
  const diff = diffDays(todayBR(new Date(now)), day)
  const label = diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : diff === -1 ? 'ontem' : `${day.slice(8, 10)}/${day.slice(5, 7)}`
  return `${label} às ${hour}`
}

// Registrado à mão numa conta depois da última leitura: o saldo do banco ainda não sabe dele.
// Quando o banco traz o lançamento (external_id) ou faz uma leitura nova, quem manda é o saldo do banco.
function isPending(t: Transaction, readAt: string | null): boolean {
  if (!t.account_id || t.external_id || t.source !== 'manual' || t.status === 'agendado') return false
  if (!readAt) return false
  return Date.parse(t.created_at) > Date.parse(readAt) && t.date >= todayBR(new Date(readAt))
}

// As contas com o saldo de agora: o do banco mais o que foi registrado à mão depois da leitura.
export function accountsNow(accounts: Account[], banks: BankItem[], txs: Transaction[]): Account[] {
  const readAt = new Map(banks.map((b) => [b.item_id, b.read_at]))
  const extra = new Map<string, number>()
  const byId = new Map(accounts.filter((a) => a.type === 'BANK').map((a) => [a.id, a]))
  for (const t of txs) {
    const acc = t.account_id ? byId.get(t.account_id) : undefined
    if (!acc || !isPending(t, readAt.get(acc.item_id) ?? null)) continue
    extra.set(acc.id, (extra.get(acc.id) ?? 0) + (t.type === 'receita' ? 1 : -1) * toCents(t.amount))
  }
  if (extra.size === 0) return accounts
  return accounts.map((a) => (extra.has(a.id) ? { ...a, balance: fromCents(toCents(a.balance) + (extra.get(a.id) ?? 0)) } : a))
}
