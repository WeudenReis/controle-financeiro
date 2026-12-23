import { Money } from '@/components/ui/money'
import { cn } from '@/lib/utils'

// Uma linha de conta de somar, dentro de um <dl>: "Contas a pagar  − R$ 120,00"
export function SumRow({ label, value, minus = false, strong = false }: { label: string; value: number; minus?: boolean; strong?: boolean }) {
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
