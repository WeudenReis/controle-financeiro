'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { SignOut } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/section'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { disablePush } from '@/lib/client/push'
import { fullDateTime } from '@/lib/client/relative-time'

// Segurança: sair, as últimas entradas (da Atividade) e como trocar a senha.
export function SecurityCard({ rev }: { rev: number }) {
  const [leaving, setLeaving] = useState(false)
  const { data } = useSWR(['sessions', rev], () => api.activity.list({ limit: 200 }), { keepPreviousData: true, revalidateOnFocus: false })
  const sessions = (data?.entries ?? []).filter((e) => e.entity === 'session').slice(0, 5)

  async function leave(all: boolean) {
    setLeaving(true)
    try {
      // quem sai deixa de receber os lembretes neste aparelho
      await disablePush().catch(() => undefined)
      await api.gate.logout(all)
      window.location.href = '/entrar'
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível sair.')
      setLeaving(false)
    }
  }

  return (
    <Card title="Segurança">
      <div className="flex flex-col gap-4">
        {sessions.length > 0 && (
          <ul className="p-divide rounded-ctl border border-p-line">
            {sessions.map((s) => (
              <li key={s.id} className="px-3 py-2.5">
                <p className="text-base">{s.summary}</p>
                <p className="text-sm text-p-ink-2">
                  {fullDateTime(s.at)}
                  {s.device ? `, ${s.device}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-p-ink-2">Trocar a senha: trocar-senha-poupi, no terminal.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => leave(false)} loading={leaving}>
            <SignOut size={18} weight="fill" aria-hidden />
            Sair
          </Button>
          <Button variant="secondary" onClick={() => leave(true)} disabled={leaving}>
            Sair de todos os aparelhos
          </Button>
        </div>
      </div>
    </Card>
  )
}
