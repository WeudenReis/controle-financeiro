import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { boardCreateSchema } from '@/lib/server/schemas'
import { createBoard } from '@/lib/server/repo/boards'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const { name } = await readBody(req, boardCreateSchema)
  const b = await createBoard(db, name)
  await recordChange(db, { action: 'criou', entity: 'board', entity_id: b.id, summary: `Quadro ${b.name} criado`, device: deviceFromRequest(req) })
  return NextResponse.json({ ...b, columns: [] }, { status: 201 })
})
