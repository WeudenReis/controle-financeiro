import { NextResponse } from 'next/server'
import { createConnectToken, hasPluggyCredentials } from '@/lib/pluggy'

export async function POST(req: Request) {
  if (!hasPluggyCredentials()) {
    return NextResponse.json(
      { error: 'Credenciais da Pluggy ausentes. Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local e reinicie o servidor.' },
      { status: 501 }
    )
  }

  try {
    // itemId opcional: quando presente, o widget abre em modo reconexão daquele banco
    const body = await req.json().catch(() => ({}))
    const itemId = body?.itemId ? String(body.itemId) : undefined
    const accessToken = await createConnectToken(itemId)
    return NextResponse.json({ accessToken })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Erro ao gerar token de conexão.' }, { status: 502 })
  }
}
