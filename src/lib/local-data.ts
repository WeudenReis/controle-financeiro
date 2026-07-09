// App roda 100% local (sem Supabase/login) — dados ficam no localStorage do navegador
export const isLocalMode = true

const TX_KEY = 'finance_local_transactions'
const PROFILE_KEY = 'finance_local_profile'
const USER_KEY = 'finance_local_user'

export const LOCAL_USER = {
  id: 'local-user',
  email: 'local@localhost',
}

export const LOCAL_PROFILE = {
  id: 'local-user',
  email: 'local@localhost',
  full_name: 'Modo Local',
  monthly_income: 0,
  role: 'admin',
  group_id: null,
}

function hasWindow() {
  return typeof window !== 'undefined'
}

function readStorage<T>(key: string, fallback: T): T {
  if (!hasWindow()) return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeStorage<T>(key: string, value: T) {
  if (!hasWindow()) return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export function getLocalUser() {
  const user = readStorage(USER_KEY, LOCAL_USER)
  if (!user?.id) return LOCAL_USER
  return user
}

export function saveLocalUser(user: any) {
  writeStorage(USER_KEY, { ...LOCAL_USER, ...user })
}

export function getLocalProfile() {
  const profile = readStorage(PROFILE_KEY, LOCAL_PROFILE)
  if (!profile?.id) return LOCAL_PROFILE
  return profile
}

export function saveLocalProfile(profile: any) {
  const current = getLocalProfile()
  writeStorage(PROFILE_KEY, { ...current, ...profile })
}

export function getLocalTransactions() {
  const txs = readStorage<any[]>(TX_KEY, [])
  return Array.isArray(txs) ? txs : []
}

export function saveLocalTransactions(transactions: any[]) {
  writeStorage(TX_KEY, transactions)
  // Notifica a UI (ex.: chip de sequência no header) que os lançamentos mudaram
  if (hasWindow()) window.dispatchEvent(new Event('poupi:tx-changed'))
}

export function addLocalTransaction(payload: any) {
  const tx = {
    id: `${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    created_at: new Date().toISOString(),
    ...payload,
  }

  const current = getLocalTransactions()
  const next = [tx, ...current]
  saveLocalTransactions(next)
  return tx
}

// Bancos conectados via Open Finance:
// [{ itemId, name, lastSync, status: 'ok' | 'reconnect', balance: number, creditBalance: number, accounts: [] }]
const BANKS_KEY = 'finance_local_banks'

export function getLocalBanks() {
  const banks = readStorage<any[]>(BANKS_KEY, [])
  return Array.isArray(banks) ? banks : []
}

export function saveLocalBanks(banks: any[]) {
  writeStorage(BANKS_KEY, banks)
  // Notifica a UI (saldo real na home, lista de bancos) que os bancos mudaram
  if (hasWindow()) window.dispatchEvent(new Event('poupi:banks-changed'))
}

// Saldo real disponível = soma dos saldos das contas bancárias conectadas (exclui cartão de crédito).
// Retorna null quando nenhum banco tem saldo conhecido (ex.: só transações manuais).
export function getRealBalance(): { bank: number; credit: number; hasData: boolean } {
  const banks = getLocalBanks()
  const withBalance = banks.filter((b) => typeof b.balance === 'number')
  const bank = withBalance.reduce((s, b) => s + (Number(b.balance) || 0), 0)
  const credit = banks.reduce((s, b) => s + (Number(b.creditBalance) || 0), 0)
  return { bank: Number(bank.toFixed(2)), credit: Number(credit.toFixed(2)), hasData: withBalance.length > 0 }
}

export function upsertLocalBank(bank: { itemId: string; [key: string]: any }) {
  const banks = getLocalBanks()
  const idx = banks.findIndex((b) => b.itemId === bank.itemId)
  if (idx >= 0) banks[idx] = { ...banks[idx], ...bank }
  else banks.push(bank)
  saveLocalBanks(banks)
  return banks
}

export function removeLocalBank(itemId: string) {
  const banks = getLocalBanks().filter((b) => b.itemId !== itemId)
  saveLocalBanks(banks)
  return banks
}

export function deleteLocalTransaction(id: string) {
  const current = getLocalTransactions()
  const next = current.filter((t) => t.id !== id)
  saveLocalTransactions(next)
  return next
}
