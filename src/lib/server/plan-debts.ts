import { formatBRL } from '@/lib/domain/money'
import { recordChange } from './changes'
import type { Db } from './db/client'
import { logText } from './http'
import { payDebtsFromPlan, type PlanDebtChange } from './repo/plan'

const SUMMARY: Record<PlanDebtChange['change'], (p: PlanDebtChange) => string> = {
  pago: (p) => `Pagamento de ${formatBRL(p.amount)} na dívida ${p.name}, visto no extrato`,
  corrigido: (p) => `Pagamento na dívida ${p.name} corrigido para ${formatBRL(p.amount)}, como no extrato`,
  tirado: (p) => `Pagamento de ${formatBRL(p.amount)} saiu da dívida ${p.name}`,
}
const ACTION = { pago: 'criou', corrigido: 'alterou', tirado: 'apagou' } as const

// Abate as dívidas com o que o plano reconheceu e anota cada mudança na Atividade. Uma falha aqui não derruba o que
// veio antes (importação, edição), que já está gravado: a próxima vez refaz a conta.
export async function recordPlanDebts(db: Db, device: string | null): Promise<void> {
  try {
    for (const p of await payDebtsFromPlan(db)) {
      await recordChange(db, { action: ACTION[p.change], entity: 'debt', entity_id: p.debt_id, summary: SUMMARY[p.change](p), device })
    }
  } catch (e) {
    console.error('Falha ao abater dívidas pelo plano:', logText(e))
  }
}
