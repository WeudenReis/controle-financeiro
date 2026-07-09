// Cálculos de métricas financeiras a partir das transações locais.

export type MonthAgg = { entrou: number; saiu: number; saldo: number }

function monthKeyOf(offset: number, base = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth() - offset, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function aggregateMonth(txs: any[], monthKey: string): MonthAgg {
  const m = txs.filter(t => String(t.date).startsWith(monthKey))
  const entrou = m.filter(t => t.type === 'receita').reduce((s, t) => s + Number(t.amount || 0), 0)
  const saiu = m.filter(t => t.type === 'despesa').reduce((s, t) => s + Number(t.amount || 0), 0)
  return { entrou, saiu, saldo: entrou - saiu }
}

// Capacidade de poupança: média das sobras (receita - despesa) dos últimos N meses
// com movimento. Ignora meses vazios para não subestimar. Nunca negativa.
export function savingsCapacity(txs: any[], months = 3): number {
  const vals: number[] = []
  for (let i = 0; i < months; i++) {
    const agg = aggregateMonth(txs, monthKeyOf(i))
    if (agg.entrou > 0 || agg.saiu > 0) vals.push(agg.saldo)
  }
  if (!vals.length) return 0
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length
  return Math.max(0, Math.round(avg))
}

export type HomeMetrics = {
  savingsRate: number | null   // % da renda que sobrou este mês
  dailyAvg: number             // gasto médio por dia decorrido no mês
  topCategory: { name: string; value: number } | null
  expenseDeltaPct: number | null // variação % das despesas vs mês anterior
  capacity: number             // capacidade mensal de poupança
}

export function computeMetrics(txs: any[]): HomeMetrics {
  const now = new Date()
  const thisKey = monthKeyOf(0, now)
  const prevKey = monthKeyOf(1, now)
  const cur = aggregateMonth(txs, thisKey)
  const prev = aggregateMonth(txs, prevKey)

  const savingsRate = cur.entrou > 0 ? Math.round((cur.saldo / cur.entrou) * 100) : null

  const dayOfMonth = now.getDate()
  const dailyAvg = cur.saiu > 0 ? cur.saiu / dayOfMonth : 0

  // maior categoria de despesa do mês
  const byCat = new Map<string, number>()
  for (const t of txs) {
    if (t.type !== 'despesa' || !String(t.date).startsWith(thisKey)) continue
    const c = t.category || 'Outros'
    byCat.set(c, (byCat.get(c) || 0) + Number(t.amount || 0))
  }
  let topCategory: { name: string; value: number } | null = null
  for (const [name, value] of Array.from(byCat.entries())) {
    if (!topCategory || value > topCategory.value) topCategory = { name, value }
  }

  const expenseDeltaPct = prev.saiu > 0 ? Math.round(((cur.saiu - prev.saiu) / prev.saiu) * 100) : null

  return {
    savingsRate,
    dailyAvg,
    topCategory,
    expenseDeltaPct,
    capacity: savingsCapacity(txs),
  }
}
