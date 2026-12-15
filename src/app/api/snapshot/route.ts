import { NextResponse } from 'next/server'
import { api } from '@/lib/server/http'
import { buildSnapshot } from '@/lib/server/repo/snapshot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Tudo o que as telas precisam, em uma chamada só.
export const GET = api(async (_req, { db }) => {
  const snap = await buildSnapshot(db)
  return NextResponse.json(snap, { headers: { 'Cache-Control': 'no-store' } })
})
