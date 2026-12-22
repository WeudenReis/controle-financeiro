import { NextResponse } from 'next/server'
import { api, siteOf } from '@/lib/server/http'
import { sendToAll } from '@/lib/server/push'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = api(async (req, { db }) => {
  const r = await sendToAll(db, { title: 'Funcionou', body: 'Seus lembretes vão chegar assim.', url: `${siteOf(req)}/settings`, tag: 'teste', ttl: 60 })
  return NextResponse.json(r)
})
