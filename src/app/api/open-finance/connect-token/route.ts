import { NextResponse } from 'next/server'
import { api, HttpError, readOptionalBody } from '@/lib/server/http'
import { createConnectToken, hasPluggyCredentials } from '@/lib/server/pluggy'
import { connectTokenSchema } from '@/lib/server/schemas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Token do widget de conexão. Com itemId, o widget abre em modo "reconectar" daquele banco.
export const POST = api(async req => {
  if (!hasPluggyCredentials()) {
    throw new HttpError(501, 'Credenciais da Pluggy ausentes. Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET e reinicie o servidor.')
  }
  const { itemId } = await readOptionalBody(req, connectTokenSchema)
  const accessToken = await createConnectToken(itemId)
  return NextResponse.json({ accessToken }, { headers: { 'Cache-Control': 'no-store' } })
})
