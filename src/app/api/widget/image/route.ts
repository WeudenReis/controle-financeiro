import { api, jsonError } from '@/lib/server/http'
import { widgetAccess } from '@/lib/server/widget/code'
import { respondWithWidget } from '@/lib/server/widget/respond'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Chamada pelo widget do iPhone, sem sessão: o código vai no cabeçalho, nunca no endereço (que fica em log).
export const GET = api(async (req, { db }) => {
  const code = /^Bearer (.{1,200})$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!code || !(await widgetAccess(db, code))) return jsonError(401, 'Código do widget inválido. Gere outro em Ajustes, no Poupi.', { 'Cache-Control': 'no-store' })
  return respondWithWidget(req, db)
})
