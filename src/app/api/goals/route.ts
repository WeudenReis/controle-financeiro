import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { goalInputSchema } from '@/lib/server/schemas'
import { createGoal } from '@/lib/server/repo/goals'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const input = await readBody(req, goalInputSchema)
  const goal = await createGoal(db, input)
  await recordChange(db, { action: 'criou', entity: 'goal', entity_id: goal.id, summary: `Meta ${goal.name} criada`, device: deviceFromRequest(req) })
  return NextResponse.json(goal, { status: 201 })
})
