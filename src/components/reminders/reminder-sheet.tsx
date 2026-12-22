'use client'

// Criar ou editar um lembrete: quando, como avisa e de quanto em quanto tempo volta.
import { useState } from 'react'
import { Trash } from '@phosphor-icons/react'
import type { Reminder, RepeatUnit } from '@/types/finance'
import { Button, IconButton } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Select } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { canAskPush, enablePush, isIphone, usePush } from '@/lib/client/push'
import { createReminder, removeReminder, updateReminder, type ReminderFields } from '@/lib/client/use-reminders'
import { isoToBRDate, todayBR } from '@/lib/domain/dates'
import { begin, clockOf, instant, REMINDER_TEXT_MAX, REPEAT_MIN_MINUTES, repeatText, sameDays, suggestions, WEEKDAYS, weekdayOf, whenText, WORKDAYS } from '@/lib/domain/reminders'
import { cn } from '@/lib/utils'
import { ClockButton } from './clock-button'
import { PushNotice } from './push-notice'
import type { NewReminder } from './reminder-provider'

const UNITS: { id: RepeatUnit; one: string; many: string }[] = [
  { id: 'minute', one: 'minuto', many: 'minutos' },
  { id: 'hour', one: 'hora', many: 'horas' },
  { id: 'day', one: 'dia', many: 'dias' },
  { id: 'week', one: 'semana', many: 'semanas' },
  { id: 'month', one: 'mês', many: 'meses' },
  { id: 'year', one: 'ano', many: 'anos' },
]
// de segunda a domingo
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const chip = 'h-11 rounded-pill border px-2.5 text-sm font-medium transition-colors lg:h-9 lg:px-3'
const chipOff = 'border-p-field bg-p-surface hover:bg-p-surface-2'
const chipOn = 'border-transparent bg-p-brand text-p-brand-ink'

interface Form {
  text: string
  day: string
  time: string
  alarm: boolean
  repeats: boolean
  // texto do campo: pode ficar vazio enquanto a pessoa troca o número
  every: string
  unit: RepeatUnit
  weekdays: number[]
  windowed: boolean
  from: string
  to: string
  until: string
  insist: ReminderFields['insist']
}

function start(now: Date, text: string, r?: Reminder): Form {
  // o de uma vez só que já passou reabre com uma hora que ainda serve
  const at = r && (r.every || Date.parse(r.at) > now.getTime()) ? r.at : suggestions(now)[0].at.toISOString()
  return {
    text: r?.text ?? text,
    day: isoToBRDate(at),
    time: clockOf(at),
    alarm: r?.alarm ?? false,
    repeats: !!r?.every,
    every: String(r?.every ?? 1),
    unit: r?.unit ?? 'day',
    weekdays: r?.weekdays ?? [],
    windowed: r?.every ? !!r.from : true,
    from: r?.from ?? '08:00',
    to: r?.to ?? '22:00',
    until: r?.until ?? '',
    insist: r?.insist ?? null,
  }
}

type Props = { onClose: () => void; draft?: NewReminder; reminder?: Reminder }

export function ReminderSheet({ draft, reminder, onClose }: Props) {
  const [now] = useState(() => new Date())
  const [f, setF] = useState(() => start(now, draft?.text ?? '', reminder))
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const [tried, setTried] = useState(false)
  const push = usePush().state
  const set = (p: Partial<Form>) => setF((old) => ({ ...old, ...p }))
  const fixedText = reminder ? reminder.line : !!draft?.line

  const every = Number(f.every)
  const short = f.unit === 'minute' || f.unit === 'hour'
  const days = f.weekdays.length > 0 ? f.weekdays : f.day ? [weekdayOf(f.day)] : []
  const rule: ReminderFields | null =
    f.day && f.time
      ? {
          text: f.text.trim(),
          at: instant(f.day, f.time).toISOString(),
          every: f.repeats ? every : null,
          unit: f.repeats ? f.unit : null,
          weekdays: f.repeats && f.unit === 'week' ? days : [],
          from: f.repeats && short && f.windowed ? f.from : null,
          to: f.repeats && short && f.windowed ? f.to : null,
          until: f.repeats && f.until ? f.until : null,
          alarm: f.alarm,
          insist: f.alarm ? null : f.insist,
        }
      : null
  const least = f.unit === 'minute' ? REPEAT_MIN_MINUTES : 1
  const badEvery = f.repeats && !(Number.isInteger(every) && every >= least && every <= 999)
  const next = rule && !badEvery ? (begin(rule, new Date())?.next_at ?? null) : null
  const problem = !rule ? 'Escolha o dia e a hora.' : badEvery ? `Use um número a partir de ${least}.` : next ? null : f.repeats ? 'Com essa repetição ele nunca tocaria.' : 'Essa hora já passou.'
  const noText = !f.text.trim()

  function pickUnit(unit: RepeatUnit) {
    const n = unit === 'minute' ? (every >= REPEAT_MIN_MINUTES ? every : 30) : f.unit === 'minute' ? 1 : every || 1
    set({ unit, every: String(n) })
  }
  function toggleDay(d: number) {
    const to = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]
    if (to.length > 0) set({ weekdays: to })
  }

  async function save() {
    setTried(true)
    if (!rule || problem || noText) return
    setBusy('save')
    // o pedido de permissão precisa sair direto do toque, antes de qualquer espera
    const asked = canAskPush() ? enablePush().catch(() => 'off' as const) : null
    let undo: (() => void) | undefined
    try {
      if (reminder) await updateReminder(reminder.id, rule)
      else if (draft) {
        const id = crypto.randomUUID()
        undo = await draft.prepare?.(id)
        await createReminder({ ...rule, id, note_id: draft.noteId, line: !!draft.line })
      }
      toast.success(`Lembrete: ${whenText(next!)}`)
      onClose()
      // a pessoa pode demorar para responder ao navegador: o lembrete já está salvo
      void asked?.then((state) => state !== 'on' && toast.error('Este aparelho está sem notificações. Dá para ligar em Ajustes.'))
    } catch (e) {
      undo?.()
      toast.error(e instanceof Error ? e.message : 'Não foi possível salvar o lembrete.')
      setBusy(null)
    }
  }
  async function remove() {
    if (!reminder) return
    setBusy('remove')
    try {
      await removeReminder(reminder.id)
      toast.success('Lembrete apagado')
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível apagar.')
      setBusy(null)
    }
  }

  return (
    <Sheet open onClose={onClose} title={reminder ? 'Editar lembrete' : 'Novo lembrete'} stickyFooter>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {fixedText ? (
          <p className="line-clamp-3 border-l-4 border-p-brand pl-3 text-lg font-semibold [overflow-wrap:anywhere]">{f.text}</p>
        ) : (
          <Field label="Lembrar de" error={tried && noText ? 'Escreva o que lembrar.' : null}>
            {(p) => <Input {...p} data-autofocus={!f.text || undefined} autoComplete="off" enterKeyHint="done" maxLength={REMINDER_TEXT_MAX} value={f.text} onChange={(e) => set({ text: e.target.value })} />}
          </Field>
        )}

        <div className="flex flex-col gap-3">
          <div role="group" aria-label="Sugestões" className="flex flex-wrap gap-1.5 lg:gap-2">
            {suggestions(now).map((s, i) => {
              const [day, time] = [isoToBRDate(s.at.toISOString()), clockOf(s.at.toISOString())]
              const on = f.day === day && f.time === time
              return (
                <button key={s.label} type="button" aria-pressed={on} data-autofocus={(i === 0 && !!f.text) || undefined} onClick={() => set({ day, time })} className={cn(chip, on ? chipOn : chipOff)}>
                  {s.label}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dia">{(p) => <Input {...p} type="date" value={f.day} min={reminder ? undefined : todayBR(now)} max="2099-12-31" onChange={(e) => set({ day: e.target.value })} className="min-w-0 appearance-none" />}</Field>
            <Field label="Hora">{(p) => <Input {...p} type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} className="min-w-0 appearance-none" />}</Field>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Segmented
            aria-label="Como avisar"
            value={f.alarm ? 'alarm' : 'notice'}
            onChange={(v) => set({ alarm: v === 'alarm' })}
            options={[
              { value: 'notice', label: 'Notificação' },
              { value: 'alarm', label: 'Despertador' },
            ]}
          />
          {f.alarm ? (
            <>
              <p className="text-sm text-p-ink-2">Chama de minuto em minuto, por 10 minutos, até você concluir.</p>
              {isIphone() && next && <ClockButton at={next} now={now} />}
            </>
          ) : (
            <Field label="Se eu não concluir">
              {(p) => (
                <Select {...p} value={f.insist ?? ''} onChange={(e) => set({ insist: (Number(e.target.value) || null) as Form['insist'] })}>
                  <option value="">Avisar uma vez só</option>
                  <option value="5">Avisar de novo a cada 5 minutos</option>
                  <option value="10">Avisar de novo a cada 10 minutos</option>
                  <option value="30">Avisar de novo a cada 30 minutos</option>
                  <option value="60">Avisar de novo a cada hora</option>
                </Select>
              )}
            </Field>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Checkbox label="Repetir" checked={f.repeats} onChange={(e) => set({ repeats: e.target.checked })} />
          {f.repeats && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="A cada" error={badEvery ? `A partir de ${least}` : null}>
                  {(p) => <Input {...p} type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={f.every} onChange={(e) => set({ every: e.target.value.replace(/\D/g, '') })} />}
                </Field>
                <Field label="Intervalo">
                  {(p) => (
                    <Select {...p} value={f.unit} onChange={(e) => pickUnit(e.target.value as RepeatUnit)}>
                      {UNITS.map((u) => (
                        <option key={u.id} value={u.id}>
                          {every === 1 ? u.one : u.many}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>
              {f.unit === 'week' && (
                <div className="flex flex-col gap-2">
                  <div role="group" aria-label="Dias da semana" className="grid grid-cols-7 gap-1.5">
                    {WEEK.map((d) => {
                      const on = days.includes(d)
                      return (
                        <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAYS[d]} onClick={() => toggleDay(d)} className={cn('h-11 rounded-ctl border text-sm font-semibold transition-colors', on ? chipOn : chipOff)}>
                          {WEEKDAYS[d].slice(0, 3)}
                        </button>
                      )
                    })}
                  </div>
                  {!sameDays(days, WORKDAYS) && (
                    <button type="button" onClick={() => set({ weekdays: WORKDAYS })} className={cn(chip, chipOff, 'self-start px-4')}>
                      Dias úteis
                    </button>
                  )}
                </div>
              )}
              {short && (
                <div className="flex flex-col gap-1">
                  <Checkbox label="Só entre estes horários" checked={f.windowed} onChange={(e) => set({ windowed: e.target.checked })} />
                  {f.windowed && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Das">{(p) => <Input {...p} type="time" value={f.from} onChange={(e) => e.target.value && set({ from: e.target.value })} className="min-w-0 appearance-none" />}</Field>
                      <Field label="Às">{(p) => <Input {...p} type="time" value={f.to} onChange={(e) => e.target.value && set({ to: e.target.value })} className="min-w-0 appearance-none" />}</Field>
                    </div>
                  )}
                </div>
              )}
              <Field label="Até (opcional)">{(p) => <Input {...p} type="date" value={f.until} min={f.day || undefined} max="2099-12-31" onChange={(e) => set({ until: e.target.value })} className="min-w-0 appearance-none" />}</Field>
            </>
          )}
        </div>

        {push && push !== 'on' && (push !== 'off' || !canAskPush()) && <PushNotice />}

        <StickyActions className="!mt-0">
          <p role="status" className={cn('pb-3 text-base', problem ? 'text-p-out' : 'font-medium')}>
            {problem ?? `${whenText(next!, now)}${f.repeats ? `. ${repeatText(rule!)}.` : ''}`}
          </p>
          <div className="flex gap-2">
            {reminder && (
              <IconButton variant="secondary" aria-label="Apagar lembrete" disabled={busy !== null} onClick={remove} className="!h-12 !w-12 !text-p-out">
                <Trash size={20} weight="fill" aria-hidden />
              </IconButton>
            )}
            <Button type="submit" size="lg" block loading={busy === 'save'} disabled={!!problem || busy !== null}>
              Salvar
            </Button>
          </div>
        </StickyActions>
      </form>
    </Sheet>
  )
}
