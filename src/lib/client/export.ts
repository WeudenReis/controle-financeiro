// Exportar: tudo é gerado no navegador (CSV, PDF e backup em JSON). Nada sai para servidor nenhum.
import type { Account, Snapshot, Transaction } from '@/types/finance'
import { formatBRL } from '@/lib/domain/money'
import { todayBR } from '@/lib/domain/dates'
import { fullDate, monthTitle } from './format'

export interface Period {
  from: string // YYYY-MM-DD
  to: string // YYYY-MM-DD
  label: string
}

export function monthPeriod(month: string): Period {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}`, label: monthTitle(month) }
}

export function rangePeriod(from: string, to: string): Period {
  return { from, to, label: `${fullDate(from)} a ${fullDate(to)}` }
}

export function inPeriod(txs: Transaction[], p: Period): Transaction[] {
  return txs
    .filter((t) => t.date >= p.from && t.date <= p.to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
}

function accountName(accounts: Account[], t: Transaction): string {
  if (!t.account_id) return 'Manual'
  return accounts.find((a) => a.id === t.account_id)?.bank_name ?? 'Banco'
}

const NATURE: Record<Transaction['nature'], string> = {
  comum: 'Comum',
  transferencia: 'Transferência própria',
  fatura: 'Fatura do cartão',
  investimento: 'Investimento',
  estorno: 'Estorno',
  ignorada: 'Ignorado',
}

function cell(v: string): string {
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

// Valor com vírgula decimal e sem separador de milhar ("-1234,50"); gasto sai negativo.
export function csvAmount(t: Pick<Transaction, 'amount' | 'type'>): string {
  const v = (t.type === 'despesa' ? -t.amount : t.amount).toFixed(2).replace('.', ',')
  return v === '-0,00' ? '0,00' : v
}

// Separador ";", vírgula decimal, UTF-8 com BOM: abre direto no Excel em português.
export function buildCsv(txs: Transaction[], accounts: Account[]): string {
  const head = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor', 'Situação', 'Natureza', 'Conta']
  const lines = [head.join(';')]
  for (const t of txs) {
    const d = t.date.split('-')
    lines.push(
      [
        `${d[2]}/${d[1]}/${d[0]}`,
        t.description,
        t.category,
        t.type === 'despesa' ? 'Gasto' : 'Ganho',
        csvAmount(t),
        t.status === 'pago' ? 'Pago' : t.status === 'pendente' ? 'Pendente' : 'Agendado',
        NATURE[t.nature],
        accountName(accounts, t),
      ]
        .map(cell)
        .join(';'),
    )
  }
  return '﻿' + lines.join('\r\n') + '\r\n'
}

export function download(filename: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const slug = (p: Period) => (p.from.slice(0, 7) === p.to.slice(0, 7) ? p.from.slice(0, 7) : `${p.from}_a_${p.to}`)

export function downloadCsv(snap: Snapshot, p: Period): number {
  const txs = inPeriod(snap.transactions, p)
  download(`poupi-lancamentos-${slug(p)}.csv`, buildCsv(txs, snap.accounts), 'text/csv;charset=utf-8')
  return txs.length
}

// Backup completo: o snapshot inteiro. A chave do canal de tempo real não entra (é segredo da sessão).
export function downloadBackup(snap: Snapshot) {
  const { realtime: _realtime, ...rest } = snap
  void _realtime
  const body = JSON.stringify({ app: 'Poupi', exported_at: new Date().toISOString(), ...rest }, null, 2)
  download(`poupi-backup-${todayBR()}.json`, body, 'application/json')
}

// ── PDF ──
export async function downloadPdf(snap: Snapshot, p: Period): Promise<number> {
  const { jsPDF } = await import('jspdf')
  const txs = inPeriod(snap.transactions, p)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 210
  const M = 16
  const INK: [number, number, number] = [20, 32, 26]
  const SOFT: [number, number, number] = [85, 99, 91]
  const LINE: [number, number, number] = [221, 227, 221]
  const IN: [number, number, number] = [31, 122, 77]
  const OUT: [number, number, number] = [178, 59, 59]

  let income = 0
  let spent = 0
  let refunds = 0
  for (const t of txs) {
    if (t.status === 'agendado') continue
    if (t.nature === 'estorno') refunds += t.amount
    else if (t.nature === 'comum') t.type === 'receita' ? (income += t.amount) : (spent += t.amount)
  }
  spent = Math.max(0, spent - refunds)
  const result = income - spent

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.setTextColor(...INK)
  doc.text('Poupi', M, 22)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(...SOFT)
  doc.text(`Lançamentos de ${p.label}`, M, 29)
  const who = snap.settings.full_name.trim()
  if (who) doc.text(who, M, 35)
  doc.setFontSize(9)
  doc.text(`Gerado em ${fullDate(todayBR())}`, W - M, 22, { align: 'right' })
  doc.setDrawColor(203, 176, 129)
  doc.setLineWidth(0.8)
  doc.line(M, 40, W - M, 40)

  // resumo
  const boxes: Array<[string, string, [number, number, number]]> = [
    ['Recebido', formatBRL(income), IN],
    ['Gasto', formatBRL(spent), OUT],
    ['Resultado', formatBRL(result), result >= 0 ? IN : OUT],
  ]
  boxes.forEach(([label, value, color], i) => {
    const x = M + i * 61
    doc.setFontSize(9)
    doc.setTextColor(...SOFT)
    doc.text(label, x, 50)
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...color)
    doc.text(value, x, 57)
    doc.setFont('helvetica', 'normal')
  })

  const colDate = M
  const colDesc = M + 22
  const colCat = M + 98
  const colAmt = W - M

  function header(y: number) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...SOFT)
    doc.text('Data', colDate, y)
    doc.text('Descrição', colDesc, y)
    doc.text('Categoria', colCat, y)
    doc.text('Valor', colAmt, y, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.3)
    doc.line(M, y + 2, W - M, y + 2)
  }

  const fit = (s: string, w: number) => {
    if (doc.getTextWidth(s) <= w) return s
    let out = s
    while (out.length > 1 && doc.getTextWidth(out + '...') > w) out = out.slice(0, -1)
    return out.trimEnd() + '...'
  }

  let y = 70
  header(y)
  y += 8
  doc.setFontSize(9)
  if (txs.length === 0) {
    doc.setTextColor(...SOFT)
    doc.text('Nenhum lançamento neste período.', M, y)
  }
  for (const t of txs) {
    if (y > 276) {
      doc.addPage()
      y = 20
      header(y)
      y += 8
      doc.setFontSize(9)
    }
    const d = t.date.split('-')
    doc.setTextColor(...SOFT)
    doc.text(`${d[2]}/${d[1]}/${d[0]}`, colDate, y)
    doc.setTextColor(...INK)
    doc.text(fit(t.description, 72), colDesc, y)
    doc.setTextColor(...SOFT)
    doc.text(fit(t.category, 34), colCat, y)
    const counts = t.nature === 'comum' || t.nature === 'estorno'
    doc.setTextColor(...(counts ? (t.type === 'receita' || t.nature === 'estorno' ? IN : OUT) : SOFT))
    doc.text(`${t.type === 'despesa' && t.nature !== 'estorno' ? '-' : '+'} ${formatBRL(t.amount)}`, colAmt, y, { align: 'right' })
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.15)
    doc.line(M, y + 2.2, W - M, y + 2.2)
    y += 6.5
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(...SOFT)
    doc.text('Poupi. Transferências, faturas e investimentos aparecem em cinza e não entram no resumo.', M, 290)
    doc.text(`Página ${i} de ${pages}`, W - M, 290, { align: 'right' })
  }
  doc.save(`poupi-lancamentos-${slug(p)}.pdf`)
  return txs.length
}
