'use client'

import { useState } from 'react'
import { CheckCircle, X } from '@phosphor-icons/react'
import type { BillNoticeSettings } from '@/types/finance'
import { useTurnOn, WHY } from '@/components/reminders/push-notice'
import { Button, IconButton } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input } from '@/components/ui/field'
import { Card } from '@/components/ui/section'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { disablePush, usePush } from '@/lib/client/push'

// Quais aparelhos recebem as notificações, e o aviso das contas.
export function NotificationCard() {
  const { state, devices, mine, bills, reload, keepBills } = usePush()
  const { busy, turnOn } = useTurnOn()
  const [testing, setTesting] = useState(false)

  async function run(work: () => Promise<unknown>) {
    try {
      await work()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.')
    }
  }
  async function test() {
    setTesting(true)
    await run(async () => {
      const { sent } = await api.push.test()
      if (sent > 0) toast.success('Enviada. Ela aparece em instantes.')
      else toast.error('Nenhum aparelho recebeu. Desligue e ligue de novo.')
      await reload()
    })
    setTesting(false)
  }

  const others = devices.filter((d) => d.id !== mine)
  const trouble = devices.find((d) => d.id === mine)?.error
  return (
    <Card title="Notificações">
      {!state ? (
        <Skeleton className="h-11" />
      ) : (
        <div className="flex flex-col gap-4">
          {state === 'on' ? (
            <>
              <p className="flex items-start gap-2 text-base">
                <CheckCircle size={22} weight="fill" aria-hidden className="shrink-0 text-p-in" />
                Ligadas neste aparelho.
              </p>
              {trouble && <p className="text-sm text-p-out">{trouble}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={test} loading={testing}>
                  Testar
                </Button>
                <Button variant="ghost" className="text-p-out" onClick={() => run(disablePush)}>
                  Desligar
                </Button>
              </div>
            </>
          ) : state === 'off' ? (
            <div>
              <Button onClick={turnOn} loading={busy}>
                Ligar neste aparelho
              </Button>
            </div>
          ) : (
            <p className="text-base">{WHY[state]?.()}</p>
          )}
          {others.length > 0 && (
            <ul aria-label="Outros aparelhos" className="p-divide rounded-ctl border border-p-line">
              {others.map((d) => (
                <li key={d.id} className="flex items-center gap-2 py-1 pl-3 pr-1">
                  <span className="min-w-0 flex-1 text-base">
                    {d.name}
                    {d.error && <span className="block text-sm text-p-out">{d.error}</span>}
                  </span>
                  <IconButton
                    aria-label={`Desligar no ${d.name}`}
                    onClick={() =>
                      run(async () => {
                        await api.push.removeDevice(d.id)
                        await reload()
                      })
                    }
                  >
                    <X size={18} weight="bold" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          {devices.length > 0 && bills && <BillNotices saved={bills} onSave={(next) => run(async () => keepBills(await api.push.bills(next)))} />}
        </div>
      )}
    </Card>
  )
}

function BillNotices({ saved, onSave }: { saved: BillNoticeSettings; onSave: (next: BillNoticeSettings) => Promise<void> }) {
  const [draft, setDraft] = useState<BillNoticeSettings | null>(null)
  const now = draft ?? saved
  // o campo de hora muda a cada tecla: grava quando ele sai do campo
  async function save(next: BillNoticeSettings) {
    setDraft(next)
    if (next.on !== saved.on || next.time !== saved.time) await onSave(next)
    // já mexeu de novo enquanto gravava: fica o que está na tela
    setDraft((d) => (d === next ? null : d))
  }
  return (
    <div className="border-t border-p-line pt-3">
      <Checkbox label="Avisar das contas" hint="Na véspera, no dia, se alguma ficar em aberto e na hora de guardar." checked={now.on} onChange={(e) => save({ ...now, on: e.target.checked })} />
      {now.on && (
        <Field label="Horário" className="mt-2 max-w-[160px]">
          {(p) => <Input {...p} type="time" value={now.time} onChange={(e) => e.target.value && setDraft({ ...now, time: e.target.value })} onBlur={() => save(now)} className="appearance-none" />}
        </Field>
      )}
    </div>
  )
}
