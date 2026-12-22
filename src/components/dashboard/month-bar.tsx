import { CaretUp } from '@phosphor-icons/react/dist/ssr'
import { daysInMonth } from '@/lib/domain/dates'
import type { MonthSummary } from '@/lib/domain/types'
import { BigMoney } from '@/components/ui/money'
import { monthName } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

// Capa da Análise: a diferença do mês e a faixa do que entrou, com o que saiu por cima. O que continua dourado sobrou.
// Saiu mais que entrou: a faixa passa da borda em --p-out. `today` só marca o dia quando o mês mostrado é o de hoje.
export function MonthBar({ month, summary, today, note }: { month: string; summary: MonthSummary; today: string; note?: string }) {
  const { received, paid, invoicePaid, leftover, ownOut, ownIn } = summary
  const over = paid > received
  const scale = Math.max(received, paid, 0.01)
  const incomeFrac = received / scale
  const spentFrac = Math.min(paid, received) / scale
  const overFrac = over ? (paid - received) / scale : 0

  const isCurrent = today.slice(0, 7) === month
  const dim = daysInMonth(month)
  const day = Number(today.slice(8, 10))
  const markerPct = isCurrent && received > 0 ? (day / dim) * incomeFrac * 100 : null
  const align = markerPct === null ? 'center' : markerPct < 14 ? 'start' : markerPct > 86 ? 'end' : 'center'

  const extras = [
    invoicePaid > 0 && `${formatBRL(invoicePaid)} de fatura`,
    ownOut > 0 && `${formatBRL(ownOut)} para uma conta sua fora do Poupi`,
  ].filter(Boolean)
  const invoice = extras.length > 0 ? `, com ${extras.join(' e ')}` : ''
  const fromOwn = ownIn > 0 ? `. ${formatBRL(ownIn)} vieram de uma conta sua fora do Poupi` : ''
  const phrase =
    received > 0
      ? `saíram ${formatBRL(paid)} de ${formatBRL(received)} recebidos${invoice}${fromOwn}`
      : paid > 0
        ? `saíram ${formatBRL(paid)}${invoice} e ainda não recebeu nada`
        : 'ainda sem movimento neste mês'

  return (
    <section aria-label={`Resumo de ${monthName(month)}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-lg text-p-ink-2">{leftover >= 0 ? 'Entraram' : 'Saíram'}</span>
        <BigMoney value={Math.abs(leftover)} className={cn('p-money-xl', leftover < 0 && 'text-p-out')} />
        <span className="text-lg text-p-ink-2">
          a mais do que {leftover >= 0 ? 'saíram' : 'entraram'} em {monthName(month)}
        </span>
      </div>

      <div className="mt-5">
        <div className="relative">
          <div
            role="img"
            aria-label={`${phrase}${isCurrent ? `, hoje é dia ${day} de ${dim}` : ''}`}
            className="flex h-3.5 gap-0.5 overflow-hidden rounded-pill"
          >
            {spentFrac > 0 && <div className="h-full bg-p-regua" style={{ width: `${spentFrac * 100}%` }} />}
            {over ? <div className="h-full bg-p-out" style={{ width: `${overFrac * 100}%` }} /> : <div className={cn('h-full flex-1', received > 0 ? 'bg-p-accent' : 'bg-p-surface-2')} />}
          </div>
          {markerPct !== null && (
            <span aria-hidden className="absolute -bottom-1 -top-1 w-[3px] -translate-x-1/2 rounded-pill bg-p-ink ring-2 ring-p-surface" style={{ left: `${markerPct}%` }} />
          )}
        </div>
        {markerPct !== null && (
          <div className="relative mt-3 h-5" aria-hidden>
            <span
              className={cn('absolute top-0 flex items-center gap-0.5 whitespace-nowrap text-sm text-p-ink-2', align === 'center' && '-translate-x-1/2', align === 'end' && '-translate-x-full')}
              style={{ left: `${markerPct}%` }}
            >
              <CaretUp size={12} weight="fill" />
              hoje
            </span>
          </div>
        )}
      </div>

      <p className={cn('text-base text-p-ink-2', markerPct === null ? 'mt-3' : 'mt-1')}>{(phrase.charAt(0).toUpperCase() + phrase.slice(1)).replace(/R\$ /g, 'R$\u00a0')}</p>
      {note && <p className="mt-1 text-base text-p-ink-2">{note}</p>}
    </section>
  )
}
