'use client'

import { Alarm, ArrowCircleDown, Bell, Circle, Plus, Receipt } from '@phosphor-icons/react'
import type { Reminder } from '@/types/finance'
import { useReminders } from '@/components/reminders/reminder-provider'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { Card } from '@/components/ui/section'
import { toast } from '@/components/ui/toast'
import { dayHeading } from '@/lib/client/format'
import { finishReminder } from '@/lib/client/use-reminders'
import { isoToBRDate } from '@/lib/domain/dates'
import { clockOf, isOpen, shownAt } from '@/lib/domain/reminders'
import { cn } from '@/lib/utils'

export interface NextMoney {
  id: string
  date: string
  label: string
  amount: number
  kind: 'entra' | 'sai'
}

type Entry = { day: string; at: string } & ({ reminder: Reminder } | { money: NextMoney })

const ROWS = 6

// O que vem pela frente, em ordem: lembretes e dinheiro, dia a dia.
export function NextUp({ money, today, until, className }: { money: NextMoney[]; today: string; until: string; className?: string }) {
  const { list, now, create, edit } = useReminders()
  const entries: Entry[] = [
    // o que já passou da hora continua no dia de hoje até ser concluído
    ...(list ?? []).filter(isOpen).map((reminder) => {
      const day = isoToBRDate(shownAt(reminder))
      return { day: day < today ? today : day, at: shownAt(reminder), reminder }
    }),
    ...money.map((m) => ({ day: m.date, at: `${m.date}T24`, money: m })),
  ]
    .filter((e) => e.day <= until)
    .sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at))
  const shown = entries.slice(0, ROWS)
  const days = Array.from(new Set(shown.map((e) => e.day)))
  const late = (r: Reminder) => !!r.due_at || Date.parse(shownAt(r)) < now.getTime()

  return (
    <Card
      title="A seguir"
      className={className}
      bodyClassName="px-4 pb-3 pt-1 lg:px-6 lg:pb-4"
      action={
        <Button variant="ghost" onClick={() => create({ text: '', noteId: null })} className="-mr-2 px-2">
          <Plus size={18} weight="bold" aria-hidden />
          Lembrete
        </Button>
      }
    >
      {shown.length === 0 ? (
        <p className="pb-2 text-base text-p-ink-2">Nada marcado para os próximos dias.</p>
      ) : (
        <ul className="p-divide">
          {days.map((day) => (
            <li key={day} className="grid grid-cols-[88px_minmax(0,1fr)] py-1 lg:grid-cols-[104px_minmax(0,1fr)]">
              <h3 className="whitespace-nowrap pt-[11px] text-sm font-semibold leading-[22px]">{dayHeading(day, today)}</h3>
              <ul>
                {shown
                  .filter((e) => e.day === day)
                  .map((e) =>
                    'reminder' in e ? (
                      <li key={e.reminder.id} className="flex items-start">
                        <button
                          type="button"
                          aria-label={`Concluir: ${e.reminder.text}`}
                          onClick={() => finishReminder(e.reminder).catch((x: unknown) => toast.error(x instanceof Error ? x.message : 'Não foi possível concluir.'))}
                          className="group -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-pill"
                        >
                          <Circle size={24} aria-hidden className="text-p-field transition-colors group-hover:text-p-in" />
                        </button>
                        <button type="button" onClick={() => edit(e.reminder)} className="flex min-h-11 min-w-0 flex-1 items-start justify-between gap-3 rounded-ctl py-[11px] pl-0.5 text-left">
                          <span className="line-clamp-2 min-w-0 text-base font-medium [overflow-wrap:anywhere]">{e.reminder.text}</span>
                          <span className={cn('flex shrink-0 items-center gap-1.5 text-base tabular-nums', late(e.reminder) ? 'font-medium text-p-out' : 'text-p-ink-2')}>
                            {e.reminder.alarm ? <Alarm size={16} weight="fill" aria-label="Despertador" /> : <Bell size={16} weight="fill" aria-hidden />}
                            {clockOf(e.at)}
                          </span>
                        </button>
                      </li>
                    ) : (
                      <li key={e.money.id} className="flex min-h-11 items-start gap-2.5 py-[11px]">
                        <span className="flex h-[22px] w-6 shrink-0 items-center justify-center">
                          {e.money.kind === 'entra' ? <ArrowCircleDown size={24} weight="fill" className="text-p-in" aria-hidden /> : <Receipt size={22} weight="fill" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-base font-medium">{e.money.label}</span>
                        <Money value={e.money.amount} tone={e.money.kind === 'entra' ? 'in' : 'none'} signed className="shrink-0 text-base font-medium" />
                      </li>
                    ),
                  )}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
