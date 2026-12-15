import { NextResponse } from 'next/server'
import { getRev } from '@/lib/server/changes'
import { api } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Barata e sem cache: o navegador confere se algo mudou.
export const GET = api(async (_req, { db }) => {
  return NextResponse.json({ rev: await getRev(db) }, { headers: { 'Cache-Control': 'no-store' } })
})
