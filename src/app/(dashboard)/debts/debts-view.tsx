'use client'

import { useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { Debt } from '@/types/finance'
import { DebtCard } from '@/components/debts/debt-card'
import { DebtDetailSheet } from '@/components/debts/debt-detail-sheet'
import { DebtFormSheet } from '@/components/debts/debt-form-sheet'
import { PaymentSheet } from '@/components/debts/payment-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { BigMoney, Money } from '@/components/ui/money'
import { Skeleton } from '@/components/ui/skeleton'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { debtProgress, debtsTotal } from '@/lib/domain/debts'

export function DebtsView() {
  const { data, error, isLoading, today } = useSnapshot()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [payId, setPayId] = useState<string | null>(null)
  // null = fechado; '' = dívida nova
  const [formId, setFormId] = useState<string | null>(null)

  const debts = useMemo(() => data?.debts ?? [], [data])
  const { open, settled } = useMemo(() => {
    const o: Debt[] = []
    const s: Debt[] = []
    for (const d of debts) (debtProgress(d, today).done ? s : o).push(d)
    return { open: o, settled: s }
  }, [debts, today])
  const total = useMemo(() => debtsTotal(open), [open])
  const flash = useFlashIds(useMemo(() => debts.map((d) => d.id), [debts]))
  const find = (id: string | null) => debts.find((d) => d.id === id) ?? null
  const detail = find(detailId)

  if (error && !data) {
    return (
      <PageShell title="Dívidas">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar suas dívidas" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  if (isLoading || !data) {
    return (
      <PageShell title="Dívidas">
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-64" />
        </div>
      </PageShell>
    )
  }

  const newButton = (
    <Button onClick={() => setFormId('')}>
      <Plus size={18} weight="bold" aria-hidden />
      Nova dívida
    </Button>
  )

  return (
    <PageShell
      title="Dívidas"
      action={debts.length > 0 ? newButton : undefined}
      actionOnMobile="barra"
      cover={
        // com uma só, o cartão dela já diz tudo
        open.length > 1 ? (
          <dl className="grid grid-cols-2 gap-4 pt-2 lg:flex lg:gap-16 lg:pt-0" aria-label="Todas as dívidas">
            <div>
              <dt className="text-base text-p-ink-2">Falta pagar</dt>
              <dd>
                <BigMoney value={total.remaining} className="p-money-xl mt-1 block" />
              </dd>
            </div>
            <div>
              <dt className="text-base text-p-ink-2">Já pago</dt>
              <dd>
                <BigMoney value={total.paid} className="p-money-xl mt-1 block" />
              </dd>
            </div>
          </dl>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4 lg:gap-6">
        {open.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            {open.map((d) => (
              <DebtCard key={d.id} debt={d} today={today} flash={flash.has(d.id)} onOpen={setDetailId} onPay={setPayId} />
            ))}
          </div>
        ) : (
          <div className="p-card">
            <EmptyState icon="HandCoins" title="Nenhuma dívida em aberto" text="Anote o que você deve e cada pagamento que fizer.">
              {debts.length === 0 && newButton}
            </EmptyState>
          </div>
        )}

        {settled.length > 0 && (
          <section className="p-card px-4 lg:px-5" aria-labelledby="quitadas">
            <h2 id="quitadas" className="pt-4 text-xl font-semibold">
              Quitadas
            </h2>
            <ul className="p-divide pb-1">
              {settled.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => setDetailId(d.id)} className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left text-base">
                    <span className="min-w-0 truncate font-medium">{d.name}</span>
                    <Money value={d.total} className="shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <DebtDetailSheet debt={detail} today={today} onClose={() => setDetailId(null)} onPay={setPayId} onEdit={setFormId} />
      <DebtFormSheet open={formId !== null} debt={find(formId)} stacked={!!detail} onClose={() => setFormId(null)} />
      <PaymentSheet debt={find(payId)} today={today} stacked={!!detail} onClose={() => setPayId(null)} />
    </PageShell>
  )
}
