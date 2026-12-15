import { eq } from 'drizzle-orm'
import type { Settings } from '@/types/finance'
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
