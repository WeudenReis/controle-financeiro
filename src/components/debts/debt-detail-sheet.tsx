'use client'

import { useMemo, useState } from 'react'
import { Trash } from '@phosphor-icons/react'
import type { Debt, DebtPayment } from '@/types/finance'
import { Button, IconButton } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { fullDate, plural } from '@/lib/client/format'
import { isSaving, useSnapshot } from '@/lib/client/use-snapshot'
import { debtProgress } from '@/lib/domain/debts'
import { formatBRL } from '@/lib/domain/money'
import { DebtNumbers } from './debt-card'

interface Props {
  debt: Debt | null
  today: string
  onClose: () => void
  onPay: (id: string) => void
  onEdit: (id: string) => void
}

export function DebtDetailSheet({ debt, ...rest }: Props) {
  return (
    <Sheet open={!!debt} onClose={rest.onClose} title={debt?.name ?? 'Dívida'}>
      {debt && <Body debt={debt} {...rest} />}
    </Sheet>
  )
}

function Body({ debt, today, onClose, onPay, onEdit }: Props & { debt: Debt }) {
  const { deleteDebt, removeDebtPayment } = useSnapshot()
  const [removing, setRemoving] = useState<DebtPayment | null>(null)
  const [deleting, setDeleting] = useState(false)
  const history = useMemo(() => [...debt.payments].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), [debt.payments])
  const { done } = debtProgress(debt, today)
  const count = history.length

  return (
    <div className="flex flex-col gap-5 pb-2">
      <DebtNumbers debt={debt} today={today} />
      {debt.note && <p className="whitespace-pre-line break-words text-base">{debt.note}</p>}

      <div className="grid grid-cols-2 gap-2">
        {!done && (
          <Button className="col-span-2" size="lg" onClick={() => onPay(debt.id)}>
            Registrar pagamento
          </Button>
        )}
        <Button variant="secondary" onClick={() => onEdit(debt.id)}>
          Editar
        </Button>
        <Button variant="secondary" className="border-p-out text-p-out" onClick={() => setDeleting(true)}>
          Apagar
        </Button>
      </div>

      <section aria-labelledby="pagamentos">
        <h3 id="pagamentos" className="mb-1 text-lg font-semibold">
          Pagamentos
        </h3>
        {count === 0 ? (
          <p className="py-3 text-base text-p-ink-2">Nenhum pagamento ainda.</p>
        ) : (
          <ul className="p-divide">
            {history.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 text-base">
                  <span className="block tabular-nums">{fullDate(p.date)}</span>
                  {p.note && <span className="block break-words text-sm text-p-ink-2">{p.note}</span>}
                </span>
                <Money value={p.amount} className="shrink-0 text-base font-medium" />
                <IconButton aria-label={`Apagar pagamento de ${formatBRL(p.amount)} em ${fullDate(p.date)}`} size="sm" disabled={isSaving(p.id)} onClick={() => setRemoving(p)} className="-mr-2 h-11 w-11">
                  <Trash size={20} weight="fill" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!removing}
        title="Apagar este pagamento?"
        message={removing ? `${formatBRL(removing.amount)} de ${fullDate(removing.date)} volta para o que falta pagar.` : undefined}
        confirmLabel="Apagar"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const p = removing
          setRemoving(null)
          if (!p) return
          removeDebtPayment(debt.id, p.id).then(
            () => toast.success('Pagamento apagado'),
            () => undefined,
          )
        }}
      />
      <ConfirmDialog
        open={deleting}
        title={`Apagar a dívida ${debt.name}?`}
        message={count > 0 ? `${count} ${plural(count, 'pagamento', 'pagamentos')} também ${plural(count, 'some', 'somem')}. Isso não pode ser desfeito.` : 'Isso não pode ser desfeito.'}
        confirmLabel="Apagar dívida"
        onClose={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false)
          onClose()
          deleteDebt(debt.id).then(
            () => toast.success('Dívida apagada'),
            () => undefined,
          )
        }}
      />
    </div>
  )
}
