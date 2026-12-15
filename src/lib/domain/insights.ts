// Avisos curtos em português, com números. Sem travessão, sem exclamação, sem tom de coach.
import type { Goal, Transaction } from '@/types/finance'
import { addMonths, daysInMonth, monthKey, monthLabel, todayBR } from './dates'
import { formatBRL } from './money'
import { goalProgress } from './goals'
import { recurringTransactionIds, upcoming } from './recurrence'
import { monthHistory, monthSummary, savingsCapacity } from './summary'
import type { Insight, Recurrence } from './types'

export interface InsightInput {
  txs: Transaction[]
  recurrences: Recurrence[]
  goals: Goal[]
  month: string
  today?: string
}

interface Candidate extends Insight {
  rank: number
}

const pct = (n: number) => `${Math.round(n)}%`.replace('-', '')

// "2027-03" -> "mar/2027"
function shortMonth(m: string): string {
  const label = monthLabel(m) // "março de 2027"
  const [name, , year] = label.split(' ')
  return `${name.slice(0, 3)}/${year}`
}

export function buildInsights(input: InsightInput): Insight[] {
  const today = input.today ?? todayBR()
  const { txs, recurrences, goals, month } = input
  const summary = monthSummary(txs, month, recurringTransactionIds(recurrences), today)
  if (summary.transactionsCount === 0) return []

  const isCurrent = month === monthKey(today)
  const out: Candidate[] = []
  const push = (c: Candidate) => out.push(c)

  // 1. Categoria que subiu contra a média dos 3 meses anteriores
  const subiram = summary.byCategory
    .filter((c) => c.average3m !== null && c.deltaPct !== null && c.deltaPct > 20 && c.amount - c.average3m >= 50)
    .sort((a, b) => b.amount - (b.average3m ?? 0) - (a.amount - (a.average3m ?? 0)))
    .slice(0, 2)
  for (const c of subiram) {
    const diff = c.amount - (c.average3m ?? 0)
    push({
      id: `categoria-subiu-${c.name}`,
      tone: 'atencao',
      rank: 10,
      title: `${c.name} subiu`,
      text: `${isCurrent ? 'Até agora, ' : ''}${c.name} soma ${formatBRL(c.amount)}, ${pct(c.deltaPct ?? 0)} acima da média dos 3 meses anteriores (${formatBRL(c.average3m ?? 0)}).`,
      amount: Math.round(diff * 100) / 100,
    })
  }

  // 2. Quanto do que entrou já está comprometido com fixos e parcelas
  const comprometido = summary.expensesFixed + summary.expensesInstallments
  if (summary.income > 0 && comprometido > 0) {
    const p = (comprometido / summary.income) * 100
    push({
      id: 'comprometido',
      tone: p >= 60 ? 'atencao' : 'neutro',
      rank: p >= 60 ? 11 : 40,
      title: 'Dinheiro já comprometido',
      text: `${pct(p)} do que você recebeu em ${monthLabel(month)} já está comprometido com gastos fixos e parcelas (${formatBRL(comprometido)} de ${formatBRL(summary.income)}).`,
      amount: comprometido,
    })
  }

  // 3. Recorrente que ficou mais cara
  const reajustes = recurrences
    .filter((r) => r.status === 'ativa' && r.type === 'despesa' && (r.priceChangePct ?? 0) > 5 && monthKey(r.lastDate) === month)
    .sort((a, b) => (b.priceChangePct ?? 0) - (a.priceChangePct ?? 0))
    .slice(0, 2)
  for (const r of reajustes) {
    push({
      id: `reajuste-${r.key}`,
      tone: 'atencao',
      rank: 12,
      title: `${r.label} ficou mais caro`,
      text: `O valor de ${r.label} subiu ${String(r.priceChangePct).replace('.', ',')}% e agora é ${formatBRL(r.amount)} por cobrança.`,
      amount: r.amount,
    })
  }

  // 4. Sobra do mês contra a média
  const prevPoints = monthHistory(txs, addMonths(month, -1), 6).filter((p) => p.income > 0 || p.expenses > 0).slice(-3)
  if (summary.income > 0 || summary.expenses > 0) {
    if (summary.leftover < 0) {
      push({
        id: 'sobra-negativa',
        tone: 'atencao',
        rank: 9,
        title: isCurrent ? 'Gastos acima do que entrou' : 'Mês no vermelho',
        text: `${isCurrent ? 'Até agora' : `Em ${monthLabel(month)}`} você gastou ${formatBRL(-summary.leftover)} a mais do que recebeu.`,
        amount: -summary.leftover,
      })
    } else if (!isCurrent && prevPoints.length > 0) {
      const avg = prevPoints.reduce((s, p) => s + p.leftover, 0) / prevPoints.length
      if (avg > 0 && summary.leftover >= avg * 1.1) {
        push({
          id: 'sobra-acima',
          tone: 'bom',
          rank: 20,
          title: 'Sobrou mais que o normal',
          text: `Sobraram ${formatBRL(summary.leftover)} em ${monthLabel(month)}, acima da média de ${formatBRL(avg)} dos meses anteriores.`,
          amount: summary.leftover,
        })
      } else if (avg > 0 && summary.leftover <= avg * 0.9) {
        push({
          id: 'sobra-abaixo',
          tone: 'atencao',
          rank: 13,
          title: 'Sobrou menos que o normal',
          text: `Sobraram ${formatBRL(summary.leftover)} em ${monthLabel(month)}, abaixo da média de ${formatBRL(avg)} dos meses anteriores.`,
          amount: summary.leftover,
        })
      }
    }
  }

  // 5. Ganho extra (só faz sentido se há uma renda recorrente para comparar)
  if (summary.incomeExtra > 0 && summary.incomeRecurring > 0) {
    push({
      id: 'ganho-extra',
      tone: 'bom',
      rank: 21,
      title: 'Ganho extra no mês',
      text: `Entraram ${formatBRL(summary.incomeExtra)} além da renda fixa em ${monthLabel(month)}.`,
      amount: summary.incomeExtra,
    })
  }

  // 6. Parcelas que terminam em até 2 meses (dinheiro que vai liberar)
  const limite = addMonths(monthKey(today), 2)
  const terminando = recurrences.filter(
    (r) => r.kind === 'parcelado' && r.status === 'ativa' && r.endMonth !== null && r.endMonth <= limite,
  )
  if (terminando.length > 0) {
    const total = terminando.reduce((s, r) => s + r.amount, 0)
    const nomes = terminando
      .slice(0, 3)
      .map((r) => `${r.label} (${shortMonth(r.endMonth ?? '')})`)
      .join(', ')
    push({
      id: 'parcelas-terminando',
      tone: 'bom',
      rank: 22,
      title: 'Parcelas perto do fim',
      text: `${terminando.length === 1 ? 'Uma parcela termina' : `${terminando.length} parcelas terminam`} nos próximos 2 meses: ${nomes}. Isso libera ${formatBRL(total)} por mês.`,
      amount: Math.round(total * 100) / 100,
    })
  }

  // 7. Metas
  const capacity = savingsCapacity(txs, today)
  const metas = goals
    .filter((g) => !g.archived_at && g.deadline)
    .map((g) => ({ g, p: goalProgress(g, capacity, today) }))
    .filter((x) => !x.p.done)
    .sort((a, b) => (a.g.deadline ?? '').localeCompare(b.g.deadline ?? ''))
    .slice(0, 2)
  for (const { g, p } of metas) {
    if (p.overdue) {
      push({
        id: `meta-atrasada-${g.id}`,
        tone: 'atencao',
        rank: 8,
        title: `Meta "${g.name}" passou do prazo`,
        text: `O prazo da meta "${g.name}" já passou e ainda faltam ${formatBRL(p.remaining)} (${pct(p.pct)} guardado).`,
        amount: p.remaining,
      })
    } else if (p.onTrack === false) {
      const ritmo = p.projectedDate
        ? `No ritmo da sua sobra média (${formatBRL(capacity)}), ela só fica pronta em ${shortMonth(p.projectedDate)}.`
        : 'Hoje não há sobra média para avançar nela.'
      push({
        id: `meta-atrasada-${g.id}`,
        tone: 'atencao',
        rank: 14,
        title: `Meta "${g.name}" fora do ritmo`,
        text: `${ritmo} Para cumprir o prazo seria preciso guardar ${formatBRL(p.requiredPerMonth ?? 0)} por mês.`,
        amount: p.requiredPerMonth ?? 0,
      })
    } else if (p.onTrack === true) {
      push({
        id: `meta-no-ritmo-${g.id}`,
        tone: 'bom',
        rank: 23,
        title: `Meta "${g.name}" no ritmo`,
        text: `Guardando ${formatBRL(p.requiredPerMonth ?? 0)} por mês, a meta "${g.name}" fica pronta no prazo. Já tem ${pct(p.pct)} (${formatBRL(p.saved)}).`,
        amount: p.requiredPerMonth ?? 0,
      })
    }
  }

  // 8. Maior gasto individual
  const maior = summary.topExpenses[0]
  if (maior) {
    const nome = maior.description.length > 40 ? `${maior.description.slice(0, 40).trim()}...` : maior.description
    push({
      id: 'maior-gasto',
      tone: 'neutro',
      rank: 50,
      title: 'Maior gasto do mês',
      text: `O maior gasto de ${monthLabel(month)} foi ${nome}, de ${formatBRL(maior.amount)}.`,
      amount: maior.amount,
    })
  }

  // 9. Projeção do mês corrente contra o mês anterior
  if (isCurrent) {
    const dia = Number(today.slice(8, 10))
    const prev = monthHistory(txs, addMonths(month, -1), 1)[0]
    if (dia >= 5 && summary.expenses > 0 && prev.expenses > 0) {
      // Só o gasto variável segue o ritmo dos dias; fixos e parcelas entram pelo que ainda deve cair
      // (multiplicar o aluguel pelos dias que faltam exagerava a previsão).
      const faltam = daysInMonth(month) - dia
      const previstos = upcoming(recurrences, today, faltam)
        .filter((u) => u.type === 'despesa' && u.date > today && u.date.startsWith(month))
        .reduce((s, u) => s + u.amount, 0)
      const projetado = Math.round((summary.expenses + (summary.expensesVariable / dia) * faltam + Math.max(previstos, summary.scheduled.amount)) * 100) / 100
      const diff = ((projetado - prev.expenses) / prev.expenses) * 100
      if (diff > 10) {
        push({
          id: 'projecao',
          tone: 'atencao',
          rank: 15,
          title: 'Mês caminha para gastar mais',
          text: `No ritmo atual você fecha o mês com cerca de ${formatBRL(projetado)} em gastos, ${pct(diff)} acima de ${monthLabel(addMonths(month, -1))} (${formatBRL(prev.expenses)}).`,
          amount: projetado,
        })
      } else if (diff < -10) {
        push({
          id: 'projecao',
          tone: 'bom',
          rank: 24,
          title: 'Mês caminha para gastar menos',
          text: `No ritmo atual você fecha o mês com cerca de ${formatBRL(projetado)} em gastos, ${pct(diff)} abaixo de ${monthLabel(addMonths(month, -1))} (${formatBRL(prev.expenses)}).`,
          amount: projetado,
        })
      }
    }
  }

  return out
    .sort((a, b) => (a.tone === 'atencao' ? 0 : 1) - (b.tone === 'atencao' ? 0 : 1) || a.rank - b.rank)
    .slice(0, 8)
    .map(({ rank: _rank, ...insight }) => insight)
}
