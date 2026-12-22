import { api } from '@/lib/server/http'
import { respondWithWidget } from '@/lib/server/widget/respond'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// O mesmo desenho, para a tela de Ajustes (exige a sessão, como o resto)
export const GET = api((req, { db }) => respondWithWidget(req, db))
