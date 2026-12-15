import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { assertWallet } from '@/lib/server/repo/wallets'
import { shortcutCreateSchema } from '@/lib/server/schemas'
import { createShortcutCode, getShortcutInfo, removeShortcut } from '@/lib/server/shortcut'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { headers: { 'Cache-Control': 'no-store' } }

export const GET = api(async (_req, { db }) => NextResponse.json({ shortcut: await getShortcutInfo(db) }, noStore))

// Gera o código do Atalho (aparece só nesta resposta) e invalida o anterior.
export const POST = api(async (req, { db }) => {
  const { wallet_id } = await readBody(req, shortcutCreateSchema)
  await assertWallet(db, wallet_id)
  const code = await createShortcutCode(db, wallet_id)
  await recordChange(db, { action: 'criou', entity: 'settings', summary: 'Código do Atalho do iPhone gerado', device: deviceFromRequest(req) })
  return NextResponse.json({ code, shortcut: await getShortcutInfo(db) }, noStore)
})

export const DELETE = api(async (req, { db }) => {
  await removeShortcut(db)
  await recordChange(db, { action: 'apagou', entity: 'settings', summary: 'Atalho do iPhone desligado', device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
