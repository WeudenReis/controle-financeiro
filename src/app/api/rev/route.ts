import { NextResponse } from 'next/server'
import { getRev } from '@/lib/server/changes'
import { api } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Barata e sem cache: o navegador confere se algo mudou nos dados (rev) ou no próprio app (build).
export const GET = api(async (_req, { db }) => {
  return NextResponse.json({ rev: await getRev(db), build: process.env.NEXT_PUBLIC_BUILD || '' }, { headers: { 'Cache-Control': 'no-store' } })
})
