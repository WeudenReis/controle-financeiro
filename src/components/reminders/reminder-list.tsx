'use client'

// O lugar "Lembretes" das Notas: tudo o que está para tocar, por dia, com ou sem nota.
import { useState } from 'react'
import { Alarm, Bell, CaretDown, CheckCircle, Circle, Note, Repeat } from '@phosphor-icons/react'
import type { Reminder } from '@/types/finance'
import { Pagination } from '@/components/ui/pagination'
import { toast } from '@/components/ui/toast'
import { finishReminder, reopenReminder } from '@/lib/client/use-reminders'
import { GROUP_LABEL, groupReminders, repeatText, shownAt, whenText, type ReminderGroup } from '@/lib/domain/reminders'
import { cn } from '@/lib/utils'
import { PushNotice } from './push-notice'
import { useReminders } from './reminder-provider'

const PAGE = 15

export function ReminderList({ wide }: { wide: boolean }) {
  const { list = [], now, edit } = useReminders()
  const [closed, setClosed] = useState<ReminderGroup[]>(['done'])
  const [page, setPage] = useState(1)
  const groups = groupReminders(list, now)

  // no celular a lista tem páginas; um grupo fechado não ocupa lugar nelas
  const open = groups.flatMap((g) => (closed.includes(g.group) ? [] : g.items))
  const pages = Math.max(1, Math.ceil(open.length / PAGE))
  const current = Math.min(page, pages)
  const visible = new Set((wide ? open : open.slice((current - 1) * PAGE, current * PAGE)).map((r) => r.id))

  const row = (r: Reminder) => {
    const group = r.done_at || r.hold ? 'done' : r.due_at ? 'late' : null
    const done = group === 'done'
    const Glyph = r.alarm ? Alarm : Bell
    const Check = done ? CheckCircle : Circle
    const repeat = repeatText(r)
    return (
      <li key={r.id} className="notas-linha relative flex items-start lg:rounded-[9px] lg:hover:bg-p-surface-2">
        <button
          type="button"
          aria-label={`${done ? 'Reabrir' : 'Concluir'}: ${r.text}`}
          onClick={() => (done ? reopenReminder(r) : finishReminder(r)).catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.'))}
          className="flex h-11 w-12 shrink-0 items-center justify-center rounded-pill lg:h-9 lg:w-9"
        >
          <Check size={wide ? 20 : 24} weight={done ? 'fill' : 'regular'} aria-hidden className={done ? 'text-n-accent' : 'text-p-ink-2'} />
        </button>
        <button type="button" data-lembrete={r.id} onClick={() => edit(r)} className="min-w-0 flex-1 rounded-[9px] py-2.5 pr-3 text-left !outline-offset-[-2px] lg:py-2">
          <span className={cn('line-clamp-2 text-base font-semibold leading-5 [overflow-wrap:anywhere] lg:text-[14px]', done && 'font-normal text-p-ink-2')}>{r.text}</span>
          <span className={cn('mt-0.5 flex flex-wrap items-center gap-x-2.5 text-sm', group === 'late' ? 'text-p-out' : 'text-p-ink-2')}>
            <span className="flex items-center gap-1">
              <Glyph size={14} aria-label={r.alarm ? 'Despertador' : undefined} aria-hidden={!r.alarm} className="shrink-0" />
              {whenText(shownAt(r), now)}
            </span>
            {repeat && (
              <span className="flex min-w-0 items-start gap-1">
                <Repeat size={14} aria-hidden className="mt-[3px] shrink-0" />
                <span className="min-w-0">{repeat}</span>
              </span>
            )}
          </span>
          {r.note_title && r.note_title !== r.text && (
            <span className="flex items-center gap-1 text-sm text-p-ink-2">
              <Note size={14} aria-hidden className="shrink-0" />
              <span className="truncate">{r.note_title}</span>
            </span>
          )}
        </button>
      </li>
    )
  }

  return (
    <div className="flex flex-col max-lg:gap-1">
      <PushNotice className="mb-3 max-lg:border max-lg:border-p-line max-lg:bg-p-surface lg:mx-1 lg:mt-2" />
      {groups.length === 0 && <p className="px-4 py-16 text-center text-lg text-p-ink-2">Nenhum lembrete</p>}
      {groups.map((g) => {
        const shut = closed.includes(g.group)
        const items = g.items.filter((r) => visible.has(r.id))
        if (!shut && items.length === 0) return null
        const label = GROUP_LABEL[g.group]
        return (
          <section key={g.group} aria-label={label} className="max-lg:mb-4 lg:mb-3">
            <h2 className="group sticky top-0 z-[5] border-p-line bg-p-surface max-lg:static max-lg:bg-transparent lg:border-b">
              <button type="button" aria-expanded={!shut} onClick={() => setClosed((c) => (shut ? c.filter((x) => x !== g.group) : [...c, g.group]))} className="flex w-full items-center justify-between px-2.5 py-2 text-left text-base font-bold max-lg:px-1 max-lg:text-xl">
                {label}
                <CaretDown size={14} weight="bold" aria-hidden className={cn('text-p-ink-2 transition-transform', shut ? '-rotate-90' : 'lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100')} />
              </button>
            </h2>
            {!shut && <ul className="notas-grupo max-lg:overflow-hidden max-lg:rounded-card max-lg:border max-lg:border-p-line max-lg:bg-p-surface lg:pt-1.5">{items.map(row)}</ul>}
          </section>
        )
      })}
      {!wide && <Pagination page={current} pageSize={PAGE} total={open.length} onChange={setPage} label="lembretes" />}
    </div>
  )
}
