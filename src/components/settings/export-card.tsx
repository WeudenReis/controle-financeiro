'use client'

import { useMemo, useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Card } from '@/components/ui/section'
import { toast } from '@/components/ui/toast'
import { downloadBackup, downloadCsv, downloadPdf, inPeriod, monthPeriod, rangePeriod } from '@/lib/client/export'
import { monthTitle, plural } from '@/lib/client/format'
import { monthKey, todayBR } from '@/lib/domain/dates'

type Format = 'csv' | 'pdf' | 'json'
type Mode = 'mes' | 'intervalo'

// Exportar: período (mês ou intervalo) e formato. Tudo é gerado aqui no navegador.
export function ExportCard({ snap }: { snap: Snapshot }) {
  const today = todayBR()
  const [format, setFormat] = useState<Format>('csv')
  const [mode, setMode] = useState<Mode>('mes')
  const [month, setMonth] = useState(monthKey(today))
  const [from, setFrom] = useState(`${monthKey(today)}-01`)
  const [to, setTo] = useState(today)
  const [busy, setBusy] = useState(false)

  const months = useMemo(() => {
    const set = new Set<string>([monthKey(today)])
    for (const t of snap.transactions) set.add(monthKey(t.date))
    return Array.from(set).sort().reverse()
  }, [snap.transactions, today])

  const invalid = mode === 'intervalo' && (!from || !to || from > to)
  const period = mode === 'mes' ? monthPeriod(month) : rangePeriod(from || today, to || today)
  const count = useMemo(() => (invalid && mode === 'intervalo' ? 0 : inPeriod(snap.transactions, period).length), [snap.transactions, period, invalid, mode])

  async function run() {
    setBusy(true)
    try {
      if (format === 'json') {
        downloadBackup(snap)
        toast.success('Backup baixado')
      } else if (format === 'csv') {
        const n = downloadCsv(snap, period)
        toast.success(`CSV baixado com ${n} ${plural(n, 'lançamento', 'lançamentos')}`)
      } else {
        const n = await downloadPdf(snap, period)
        toast.success(`PDF baixado com ${n} ${plural(n, 'lançamento', 'lançamentos')}`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível gerar o arquivo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Exportar">
      <div className="flex flex-col gap-4">
        <Segmented
          aria-label="Formato"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'csv', label: 'CSV' },
            { value: 'pdf', label: 'PDF' },
            { value: 'json', label: 'Backup' },
          ]}
        />
        {format === 'json' ? (
          <p className="text-base text-p-ink-2">O backup guarda tudo o que há no app em um arquivo JSON, sem filtro de período.</p>
        ) : (
          <>
            <Segmented
              aria-label="Período"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'mes', label: 'Mês' },
                { value: 'intervalo', label: 'Intervalo' },
              ]}
            />
            {mode === 'mes' ? (
              <Field label="Mês">
                {(p) => (
                  <Select {...p} value={month} onChange={(e) => setMonth(e.target.value)}>
                    {months.map((m) => (
                      <option key={m} value={m}>
                        {monthTitle(m)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Field label="De" error={invalid && from > to ? 'A data inicial passa da final.' : null}>
                  {(p) => <Input {...p} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}
                </Field>
                <Field label="Até">{(p) => <Input {...p} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
              </div>
            )}
            <p className="text-sm text-p-ink-2" aria-live="polite">
              {count} {plural(count, 'lançamento', 'lançamentos')} neste período.
            </p>
          </>
        )}
        <div>
          <Button onClick={run} loading={busy} disabled={format !== 'json' && invalid}>
            {format === 'json' ? 'Baixar backup' : format === 'csv' ? 'Baixar CSV' : 'Baixar PDF'}
          </Button>
        </div>
      </div>
    </Card>
  )
}
