import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api } from '@/lib/server/http'
import { createWidgetCode, getWidgetInfo, removeWidget } from '@/lib/server/widget/code'
import { widgetScript } from '@/lib/widget/script'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { headers: { 'Cache-Control': 'no-store' } }

export const GET = api(async (_req, { db }) => NextResponse.json({ widget: await getWidgetInfo(db) }, noStore))

// Gera o código e devolve o widget pronto para colar (só nesta resposta). O código anterior para de valer.
export const POST = api(async (req, { db }) => {
  const code = await createWidgetCode(db)
  await recordChange(db, { action: 'criou', entity: 'settings', summary: 'Widget do iPhone gerado', device: deviceFromRequest(req) })
  // a origem já foi conferida com o host pelo `api`
  const site = req.headers.get('origin') ?? new URL(req.url).origin
  return NextResponse.json({ script: widgetScript(site, code), widget: await getWidgetInfo(db) }, noStore)
})

export const DELETE = api(async (req, { db }) => {
  await removeWidget(db)
  await recordChange(db, { action: 'apagou', entity: 'settings', summary: 'Widget do iPhone desligado', device: deviceFromRequest(req) })
  return NextResponse.json({ ok: true })
})
