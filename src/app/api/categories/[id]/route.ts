import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, idParam, jsonError, readBody } from '@/lib/server/http'
import { categoryPatchSchema } from '@/lib/server/schemas'
import { deleteCategory, getCategory, updateCategory } from '@/lib/server/repo/categories'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type P = { id: string }

export const PATCH = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const patch = await readBody(req, categoryPatchSchema)
  const before = await getCategory(db, id)
  const r = await updateCategory(db, id, patch)
  if (r.ok) {
    const renomeou = before !== null && before.name !== r.category.name
    await recordChange(db, {
      action: 'alterou',
      entity: 'category',
      entity_id: id,
      summary: renomeou ? `Categoria ${before.name} renomeada para ${r.category.name}` : `Categoria ${r.category.name} alterada`,
      device: deviceFromRequest(req),
    })
    return NextResponse.json(r.category)
  }
  if (r.reason === 'not_found') return jsonError(404, 'Categoria não encontrada.')
  if (r.reason === 'protected') return jsonError(409, 'A categoria "Outros" não pode ser renomeada.')
  return jsonError(409, 'Já existe uma categoria com esse nome.')
})

export const DELETE = api<P>(async (req, { db, params }) => {
  const id = idParam(params)
  const before = await getCategory(db, id)
  const r = await deleteCategory(db, id)
  if (r === 'not_found') return jsonError(404, 'Categoria não encontrada.')
  if (r === 'protected') return jsonError(409, 'A categoria "Outros" não pode ser apagada.')
  await recordChange(db, {
    action: 'apagou',
    entity: 'category',
    entity_id: id,
    summary: `Categoria ${before?.name ?? ''} apagada`.replace('  ', ' '),
    device: deviceFromRequest(req),
  })
  return NextResponse.json({ ok: true })
})
