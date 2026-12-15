import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { api, readBody } from '@/lib/server/http'
import { budgetSchema } from '@/lib/server/schemas'
import { setBudget } from '@/lib/server/repo/budgets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// { category, limit }: limite 0 apaga o orçamento da categoria.
export const PUT = api(async (req, { db }) => {
  const { category, limit } = await readBody(req, budgetSchema)
  const saved = await setBudget(db, category, limit)
  await recordChange(db, {
    action: saved ? 'definiu' : 'removeu',
    entity: 'budget',
    entity_id: category,
    summary: saved ? `Orçamento de ${category} definido em ${formatBRL(saved.limit)}` : `Orçamento de ${category} removido`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(saved ?? { category, limit: 0 })
})
