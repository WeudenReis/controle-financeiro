import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, jsonError, readBody } from '@/lib/server/http'
import { categoryCreateSchema } from '@/lib/server/schemas'
import { createCategory } from '@/lib/server/repo/categories'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const input = await readBody(req, categoryCreateSchema)
  const r = await createCategory(db, input)
  if (!r.ok) return jsonError(409, 'Já existe uma categoria com esse nome.')
  await recordChange(db, {
    action: 'criou',
    entity: 'category',
    entity_id: r.category.id,
    summary: `Categoria ${r.category.name} criada`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(r.category, { status: 201 })
})
