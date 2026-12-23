'use client'

import { useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { PlanItem, PlanMoment } from '@/types/finance'
import { MonthSwitch } from '@/components/analysis/month-switch'
import { PaymentSheet } from '@/components/debts/payment-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { ItemFormSheet, type ItemDraft } from '@/components/plan/item-form-sheet'
import { LineSheet } from '@/components/plan/line-sheet'
import { PlanTop } from '@/components/plan/plan-top'
import { SaveSheet } from '@/components/plan/save-sheet'
import { SideCard } from '@/components/plan/side-card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { addMonths, monthKey } from '@/lib/domain/dates'
import type { PlanLine } from '@/lib/domain/plan'

const AHEAD = 12

export function PlanView() {
  const { data, error, isLoading, today, planMonth, planInput, markPlan } = useSnapshot()
  const current = monthKey(today)
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked ?? current
  const [openId, setOpenId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ItemDraft | null>(null)
  const [payDebt, setPayDebt] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const view = useMemo(() => planMonth?.(month) ?? null, [planMonth, month])
  const lines = useMemo(() => view?.sides.flatMap((s) => [...s.incomes, ...s.bills, ...s.reserves]) ?? [], [view])
  // conta que acabou de ser paga (chegou do banco ou de outro aparelho)
  const paidIds = useMemo(() => lines.filter((l) => l.state === 'pago').map((l) => l.item.id), [lines])
  const flash = useFlashIds(paidIds)
  const open = lines.find((l) => l.item.id === openId) ?? null

  if (error && !data) {
    return (
      <PageShell title="Plano">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar seu plano" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  if (isLoading || !data || !view || !planInput) {
    return (
      <PageShell title="Plano" cover={<div className="h-[237px] lg:h-[115px]" aria-hidden />}>
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </PageShell>
    )
  }

  const items = data.plan.items
  const create = (kind: PlanItem['kind'], moment: PlanMoment) => setDraft({ item: null, kind, moment })
  const newButton = (
    <Button onClick={() => create('conta', 'salario')}>
      <Plus size={18} weight="bold" aria-hidden />
      Nova conta
    </Button>
  )
  const switcher = (cls: string) => <MonthSwitch month={month} current={current} earliest={earliest} latest={addMonths(current, AHEAD)} label="Mês do plano" onChange={setPicked} className={cls} />
  const toggle = (l: PlanLine) => {
    markPlan({ item_id: l.item.id, month, state: l.manual ? null : 'pago', amount: null, date: l.manual ? null : today }).catch(() => undefined)
  }
  const earliest = items.reduce((m, i) => (i.from_month < m ? i.from_month : m), current)

  return (
    <PageShell
      title="Plano"
      actionOnMobile="barra"
      action={
        items.length > 0 ? (
          <>
            {switcher('max-lg:hidden')}
            {newButton}
          </>
        ) : undefined
      }
      cover={
        items.length > 0 ? (
          <div className="flex flex-col gap-5 pt-2 lg:pt-0">
            {switcher('lg:hidden')}
            <PlanTop view={view} today={today} onSaving={() => setSaving(true)} />
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <div className="p-card">
          <EmptyState icon="ListChecks" title="Monte o plano do mês" text="Diga o que você paga em cada recebimento. O Poupi marca sozinho quando o pagamento aparece no extrato.">
            {newButton}
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:gap-6">
          <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
            {view.sides.map((s) => (
              <SideCard key={`${s.moment}-${month}`} side={s} view={view} today={today} flash={flash} onOpen={setOpenId} onToggle={toggle} onCreate={create} onSaving={() => setSaving(true)} />
            ))}
          </div>
        </div>
      )}

      <LineSheet
        line={open}
        view={view}
        input={planInput}
        onClose={() => setOpenId(null)}
        onEdit={(item) => setDraft({ item, kind: item.kind, moment: item.moment })}
        onPayDebt={setPayDebt}
      />
      <SaveSheet view={view} today={today} open={saving} onClose={() => setSaving(false)} />
      <ItemFormSheet draft={draft} month={month} stacked={!!open} onClose={() => setDraft(null)} />
      <PaymentSheet debt={data.debts.find((d) => d.id === payDebt) ?? null} today={today} stacked={!!open} onClose={() => setPayDebt(null)} />
    </PageShell>
  )
}
