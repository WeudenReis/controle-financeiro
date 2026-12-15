import { NextResponse } from 'next/server'
import { recordChange } from '@/lib/server/changes'
import { formatBRL } from '@/lib/domain/money'
import { parseAmountCents } from '@/lib/domain/shortcut-amount'
import { api, jsonError, readBody } from '@/lib/server/http'
import { shortcutPurchaseSchema } from '@/lib/server/schemas'
import { registerPurchase } from '@/lib/server/shortcut'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_CENTS = 2_000_000

// Chamada pelo Atalho do iPhone, sem sessão: { codigo, valor, lugar }. Só registra; nunca devolve dados do app.
// `mensagem` serve para o Atalho mostrar numa notificação, se ele quiser.
export const POST = api(async (req, { db }) => {
  const body = await readBody(req, shortcutPurchaseSchema)
  const cents = parseAmountCents(body.valor)
  if (cents !== null && cents > MAX_CENTS) return jsonError(400, 'Valor alto demais para uma compra por aproximação.')
  const r = await registerPurchase(db, { code: body.codigo, cents, place: String(body.lugar ?? '') })
  if (r.status === 'denied') return jsonError(401, 'Código do Atalho inválido. Gere outro em Ajustes, no Poupi.')
  if (r.status === 'no-wallet') return jsonError(409, 'A carteira deste Atalho foi apagada. Configure de novo em Ajustes.')
  if (r.status === 'no-amount') {
    // com lugar e sem valor foi uma compra de verdade que o iPhone não detalhou: deixa rastro para ele lançar
    const summary = r.place ? `O iPhone avisou uma compra em ${r.place} no ${r.wallet}, mas sem o valor. Registre à mão.` : `Atalho do iPhone conectado ao ${r.wallet}`
    await recordChange(db, { action: 'avisou', entity: 'wallet', summary, device: 'iPhone' })
    return NextResponse.json({ ok: true, mensagem: r.place ? 'O valor não veio. Registre esta compra no Poupi.' : 'Conectado ao Poupi. Agora é só pagar.' })
  }
  const { amount, category, description, id } = r.transaction
  if (r.status === 'ok') {
    await recordChange(db, { action: 'criou', entity: 'transaction', entity_id: id, summary: `Compra de ${formatBRL(amount)} em ${description}, no ${r.wallet}`, device: 'iPhone' })
  }
  return NextResponse.json({ ok: true, mensagem: `${formatBRL(amount)} em ${category}` })
})
