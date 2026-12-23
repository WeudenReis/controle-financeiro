'use client'

import { CaretRight } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { MOMENT_LABEL } from '@/components/plan/plan-utils'
import { BigMoney, Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { plural, shortDate } from '@/lib/client/format'
import { whenLabel } from '@/lib/domain/bank-reads'
import type { Daily } from '@/lib/domain/daily'
import { cn } from '@/lib/utils'

const until = (d: Daily) => `até ${d.next.moment === 'salario' ? 'o' : 'a'} ${MOMENT_LABEL[d.next.moment].toLowerCase()}, ${shortDate(d.next.payday)}`

// Uma frase só: o que mais importa saber agora
function Line({ d }: { d: Daily }) {
  if (d.short > 0)
    return (
      <span className="text-p-warn">
        Faltam <Money value={d.short} /> na conta {until(d)}
      </span>
    )
  if (d.over > 0)
    return (
      <span className="text-p-warn">
        Passou <Money value={d.over} />
        {d.tomorrow !== null && (
          <>
            . Amanhã dá <Money value={d.tomorrow} />
          </>
        )}
      </span>
    )
  if (d.spent > 0)
    return (
      <>
        Já foram <Money value={d.spent} /> de <Money value={d.perDay} />
      </>
    )
  return <>Por dia {until(d)}</>
}

export function TodayCard({ daily: d, data, now, className }: { daily: Daily; data: Snapshot; now: Date; className?: string }) {
  const [open, setOpen] = useState(false)
  const used = d.perDay > 0 ? Math.min(100, (d.spent / d.perDay) * 100) : 0
  return (
    <section aria-label="Para gastar hoje" className={cn('p-card', className)}>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-card px-4 pb-5 pt-4 text-left lg:px-6 lg:pb-6 lg:pt-5">
        <span className="flex items-center justify-between gap-3">
          <span className="text-xl font-semibold">Para gastar hoje</span>
          <CaretRight size={18} weight="bold" aria-hidden className="text-p-ink-2" />
        </span>
        <BigMoney value={d.left} className="p-money-l mt-1 block" />
        {used > 0 && (
          <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-pill bg-p-surface-2">
            <span className={cn('block h-full rounded-pill', d.over > 0 ? 'bg-p-warn' : 'bg-p-regua')} style={{ width: `${Math.max(2, used)}%` }} />
          </span>
        )}
        <span className="mt-2 block text-base text-p-ink-2">
          <Line d={d} />
        </span>
        {d.left === 0 && d.extra > 0 && (
          <span className="mt-1 block text-base text-p-ink-2">
            Você guardou <Money value={d.extra} className="font-medium text-p-ink" /> além do plano
          </span>
        )}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Para gastar hoje">
        <Sum d={d} data={data} now={now} />
      </Sheet>
    </section>
  )
}

function Row({ label, value, minus = false, strong = false }: { label: string; value: number; minus?: boolean; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-2.5 text-base', strong && 'font-semibold')}>
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0">
        {minus && <span aria-label="menos">− </span>}
        {value < 0 && <span aria-label="negativo">− </span>}
        <Money value={Math.abs(value)} />
      </dd>
    </div>
  )
}

// De onde sai o número, linha por linha
function Sum({ d, data, now }: { d: Daily; data: Snapshot; now: Date }) {
  const read = data.banks.map((b) => b.read_at).filter((x): x is string => !!x).sort()[0]
  return (
    <div className="flex flex-col gap-4 pb-2">
      <BigMoney value={d.left} className="p-money-l block" />
      <dl className="p-divide">
        <Row label="Na conta" value={d.account} />
        {d.bills > 0 && <Row label="Contas a pagar" value={d.bills} minus />}
        {d.save > 0 && <Row label="Guardar na caixinha" value={d.save} minus />}
        {d.ahead > 0 && <Row label="O que os próximos recebimentos não cobrem" value={d.ahead} minus />}
        {d.settled > 0 && <Row label="Gasto de hoje, já fora do saldo" value={d.settled} />}
        <Row label={`${d.short > 0 ? 'Falta' : 'Livre'} ${until(d)}`} value={d.start} strong />
        {d.short === 0 && <Row label={`Dividido por ${d.days} ${plural(d.days, 'dia', 'dias')}`} value={d.perDay} />}
        {d.spent > 0 && <Row label="Gasto hoje" value={d.spent} minus />}
        {d.spent > 0 && d.short === 0 && <Row label="Ainda dá hoje" value={d.left} strong />}
        {d.tomorrow !== null && d.short === 0 && <Row label="Amanhã, por dia" value={d.tomorrow} />}
      </dl>
      {d.extra > 0 && (
        <p className="text-base">
          Você guardou <Money value={d.extra} className="font-medium" /> além do que o plano pedia. Com esse dinheiro na conta, dariam <Money value={d.perDayWithExtra} className="font-medium" /> por dia.
        </p>
      )}
      <div className="flex flex-col gap-1 text-sm text-p-ink-2">
        {d.late && <p>{d.late === 'salario' ? 'O pagamento do 5º dia útil' : 'A comissão'} ainda não apareceu e ficou fora da conta.</p>}
        {read && <p>Saldo lido {whenLabel(read, now.getTime())}. Compra de depois disso só entra se você registrar.</p>}
        {data.wallets.map((w) => (
          <p key={w.id}>
            {w.name} fica à parte: <Money value={w.balance} />.
          </p>
        ))}
      </div>
    </div>
  )
}
