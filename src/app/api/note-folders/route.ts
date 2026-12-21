import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { createFolder } from '@/lib/server/repo/notes'
import { noteFolderSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const { name } = await readBody(req, noteFolderSchema)
  const folder = await createFolder(db, name)
  await recordChange(db, { action: 'criou', entity: 'note', entity_id: folder.id, summary: `Pasta ${name} criada nas notas`, device: deviceFromRequest(req) })
  return NextResponse.json(folder, { status: 201 })
})
