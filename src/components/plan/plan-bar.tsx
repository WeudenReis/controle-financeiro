import { planBlocks, planFate, type BlockTone as Tone, type PlanMonth, type PlanSide } from '@/lib/domain/plan'
import { formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

const TONE: Record<Tone, string> = {
  paid: 'bg-p-in',
  open: 'bg-p-surface-2 border border-p-field',
  // champagne é só o que vai para a caixinha; o que fica para gastar é cinza
  reserve: 'bg-p-field',
  save: 'bg-p-accent',
  left: 'bg-p-field',
}

export function Swatch({ tone }: { tone: Tone }) {
  return <span aria-hidden className={cn('h-3 w-3 shrink-0 rounded-[4px]', TONE[tone])} />
}

// O dinheiro do recebimento repartido: um bloco por conta, do tamanho do valor. Bloco cheio = já paga.
// Se as contas passam do que entra, um risco mostra onde o dinheiro acaba.
export function PlanBar({ side, view, small }: { side: PlanSide; view: PlanMonth; small?: boolean }) {
  const { blocks, limit } = planBlocks(side, view)
  const over = limit !== null
  const fate = planFate(view)
  const last = side.moment === 'comissao'
  const left = last ? fate.stay : side.left
  const box = last && fate.box > 0 ? `${formatBRL(fate.box)} para a caixinha, ` : ''
  const result = `${box}${left < 0 ? `faltam ${formatBRL(-left)}` : `ficam ${formatBRL(left)}`}`
  return (
    <div className="relative" role="img" aria-label={`${formatBRL(side.paid)} pagos, ${formatBRL(side.toPay)} a pagar, ${result}`}>
      <div className={cn('flex gap-[3px]', small ? 'h-3' : 'h-8')}>
        {blocks.length === 0 && <span className="flex-1 rounded-md bg-p-surface-2" />}
        {blocks.map((b) => (
          <span
            key={b.key}
            style={{ flexGrow: b.cents }}
            className={cn('min-w-[4px] basis-0 transition-colors duration-500', small ? 'rounded-[3px]' : 'rounded-[5px]', TONE[b.tone])}
          />
        ))}
      </div>
      {over && <span aria-hidden className="absolute -bottom-1 -top-1 w-[3px] -translate-x-1/2 rounded-pill bg-p-out ring-2 ring-p-surface" style={{ left: `${limit * 100}%` }} />}
    </div>
  )
}
