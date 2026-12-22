import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { debtInputSchema } from '@/lib/server/schemas'
import { createDebt } from '@/lib/server/repo/debts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const debt = await createDebt(db, await readBody(req, debtInputSchema))
  await recordChange(db, { action: 'criou', entity: 'debt', entity_id: debt.id, summary: `Dívida ${debt.name} criada`, device: deviceFromRequest(req) })
  return NextResponse.json(debt, { status: 201 })
})
