'use client'

// O lembrete que tocou: concluir ou adiar. É a tela que abre ao tocar na notificação.
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Alarm, Bell, Note } from '@phosphor-icons/react'
import type { Reminder } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { finishReminder, snoozeReminder } from '@/lib/client/use-reminders'
import { addDays, todayBR } from '@/lib/domain/dates'
import { instant, MIN, repeatText, shownAt, whenText } from '@/lib/domain/reminders'

const LATER: { label: string; until: (now: Date) => Date }[] = [
  { label: '10 min', until: (now) => new Date(now.getTime() + 10 * MIN) },
  { label: '1 hora', until: (now) => new Date(now.getTime() + 60 * MIN) },
  { label: 'Amanhã', until: (now) => instant(addDays(todayBR(now), 1), '09:00') },
]

export function RingSheet({ reminder: r, now, onEdit, onClose }: { reminder: Reminder; now: Date; onEdit: () => void; onClose: () => void }) {
  const router = useRouter()
  const path = usePathname()
  const open = useSearchParams().get('n')
  const onNote = path === '/notes' && open === r.note_id
  const act = (run: () => Promise<void>) => {
    onClose()
    run().catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.'))
  }
  const Glyph = r.alarm ? Alarm : Bell
  const repeat = repeatText(r)
  return (
    <Sheet open onClose={onClose} title={r.text} size="sm">
      <div className="flex flex-col gap-5 pb-2">
        <p className="flex items-center gap-2 text-lg text-p-ink-2">
          <Glyph size={22} weight="fill" aria-hidden className="shrink-0 text-p-brand" />
          <span>
            {whenText(shownAt(r), now)}
            {repeat && <span className="block text-base">{repeat}</span>}
          </span>
        </p>
        <Button size="lg" block data-autofocus onClick={() => act(() => finishReminder(r))}>
          Concluir
        </Button>
        <div role="group" aria-label="Adiar" className="flex flex-col gap-2">
          <p aria-hidden className="text-sm font-medium">
            Adiar
          </p>
          <div className="grid grid-cols-3 gap-2">
            {LATER.map((l) => (
              <Button key={l.label} variant="secondary" className="px-2" onClick={() => act(() => snoozeReminder(r, l.until(new Date())))}>
                {l.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          {r.note_id && !onNote && (
            <Button
              variant="ghost"
              block
              onClick={() => {
                onClose()
                router.push(`/notes?n=${r.note_id}`, { scroll: false })
              }}
            >
              <Note size={18} weight="fill" aria-hidden />
              Abrir nota
            </Button>
          )}
          <Button variant="ghost" block onClick={onEdit}>
            Editar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
