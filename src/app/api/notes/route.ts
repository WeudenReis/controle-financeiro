import { NextResponse } from 'next/server'
import { api } from '@/lib/server/http'
import { listNotes } from '@/lib/server/repo/notes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Lista (sem o texto inteiro) e pastas. ?q= procura no texto, sem ligar para acento.
export const GET = api(async (req, { db }) => {
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 200)
  return NextResponse.json(await listNotes(db, q), { headers: { 'Cache-Control': 'no-store' } })
})
