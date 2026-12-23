import { eq } from 'drizzle-orm'
import type { Settings, Vault } from '@/types/finance'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { settings } from '../db/schema'

const PROFILE_KEY = 'profile'

interface ProfileValue {
  full_name: string
  monthly_income_cents: number
}

export async function getSettings(db: Db): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, PROFILE_KEY))
  const v = (row?.value ?? {}) as Partial<ProfileValue>
  return {
    full_name: typeof v.full_name === 'string' ? v.full_name : '',
    monthly_income: fromCents(typeof v.monthly_income_cents === 'number' ? v.monthly_income_cents : 0),
  }
}

export async function saveSettings(db: Db, input: Settings): Promise<Settings> {
  const value: ProfileValue = { full_name: input.full_name, monthly_income_cents: toCents(input.monthly_income) }
  await db
    .insert(settings)
    .values({ key: PROFILE_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
  return getSettings(db)
}

const VAULT_KEY = 'vault'
// retiradas marcadas como "era para tirar" que ficam guardadas; as mais antigas saem
const MAX_MEANT = 500

const readVault = (value: unknown): Vault => {
  const v = (value ?? {}) as Partial<Vault>
  return { since: typeof v.since === 'string' ? v.since : null, ok: Array.isArray(v.ok) ? v.ok : [] }
}

export async function getVault(db: Db): Promise<Vault> {
  const [row] = await db.select().from(settings).where(eq(settings.key, VAULT_KEY))
  return readVault(row?.value)
}

// Lê e grava com a linha travada: dois toques seguidos em retiradas diferentes não se apagam.
export async function changeVault(db: Db, change: (v: Vault) => Vault): Promise<Vault> {
  return db.transaction(async (t) => {
    await t.insert(settings).values({ key: VAULT_KEY, value: { since: null, ok: [] } }).onConflictDoNothing()
    const [row] = await t.select().from(settings).where(eq(settings.key, VAULT_KEY)).for('update')
    const next = change(readVault(row?.value))
    const value = { ...next, ok: Array.from(new Set(next.ok)).slice(-MAX_MEANT) }
    await t.update(settings).set({ value }).where(eq(settings.key, VAULT_KEY))
    return value
  })
}
