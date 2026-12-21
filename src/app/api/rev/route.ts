import { NextResponse } from 'next/server'
import { getRev } from '@/lib/server/changes'
import { api } from '@/lib/server/http'
import { lastNote } from '@/lib/server/repo/notes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Barata e sem cache: o navegador confere se algo mudou nos dados (rev), no próprio app (build) e qual foi a
// última nota escrita (para continuar em outro aparelho).
export const GET = api(async (_req, { db }) => {
  const [rev, note] = await Promise.all([getRev(db), lastNote(db)])
  return NextResponse.json({ rev, note, build: process.env.NEXT_PUBLIC_BUILD || '' }, { headers: { 'Cache-Control': 'no-store' } })
})
