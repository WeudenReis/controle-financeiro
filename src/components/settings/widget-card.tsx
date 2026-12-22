'use client'

import { useState } from 'react'
import { CheckCircle } from '@phosphor-icons/react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { buttonClasses } from '@/components/ui/button-styles'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Card } from '@/components/ui/section'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { CopyButton, Steps } from './guide-parts'

const APP_STORE = 'https://apps.apple.com/br/app/scriptable/id1405459188'

// Widget da tela de início. App instalado pelo Safari não pode criar widget, então quem mostra é o Scriptable
// (grátis): ele baixa o desenho pronto do Poupi com um código que só serve para isso.
export function WidgetCard({ rev }: { rev: number }) {
  const { data, mutate } = useSWR(['widget', rev], () => api.widget.get(), { keepPreviousData: true })
  const info = data?.widget ?? null
  const [script, setScript] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'novo' | 'desligar' | null>(null)

  async function generate() {
    setBusy(true)
    try {
      const r = await api.widget.create()
      setScript(r.script)
      await mutate({ widget: r.widget }, { revalidate: false })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível gerar o widget.')
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  async function turnOff() {
    try {
      await api.widget.remove()
      await mutate({ widget: null }, { revalidate: false })
      toast.success('Widget desligado')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível desligar.')
    } finally {
      setConfirming(null)
    }
  }

  return (
    <Card title="Widget no iPhone">
      <div className="flex flex-col gap-4">
        {/* o mesmo desenho que vai para o iPhone, na mesma cor de fundo */}
        <div className="w-full max-w-[364px] overflow-hidden rounded-[22px] bg-p-side">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/widget/preview?familia=medium&v=${rev}`} alt="Prévia do widget, com o dinheiro na conta, o guardado e as contas a pagar" width={364} height={170} className="block h-auto w-full" />
        </div>
        {info ? (
          <>
            <p className="flex items-start gap-2 text-base">
              <CheckCircle size={22} weight="fill" aria-hidden className={info.seen_at ? 'shrink-0 text-p-in' : 'shrink-0 text-p-ink-2'} />
              {info.seen_at ? 'Funcionando no iPhone.' : 'Gerado. Falta colocar no iPhone.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setConfirming('novo')}>
                Colocar de novo
              </Button>
              <Button variant="ghost" className="text-p-out" onClick={() => setConfirming('desligar')}>
                Desligar
              </Button>
            </div>
          </>
        ) : (
          <div>
            <Button onClick={generate} loading={busy}>
              Colocar no iPhone
            </Button>
          </div>
        )}
      </div>

      {script && <Guide script={script} connected={!!info?.seen_at} onClose={() => setScript(null)} />}
      <ConfirmDialog
        open={confirming === 'novo'}
        title="Colocar de novo?"
        message="O widget que está no iPhone para de funcionar até você colar o novo."
        confirmLabel="Gerar outro"
        onConfirm={generate}
        onClose={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'desligar'}
        title="Desligar o widget?"
        message="O iPhone deixa de receber seus números."
        confirmLabel="Desligar"
        onConfirm={turnOff}
        onClose={() => setConfirming(null)}
      />
    </Card>
  )
}

function Guide({ script, connected, onClose }: { script: string; connected: boolean; onClose: () => void }) {
  const b = (t: string) => <strong className="font-semibold text-p-ink">{t}</strong>
  const steps: React.ReactNode[] = [
    <>
      Instale o {b('Scriptable')}, grátis, e abra uma vez.
      <div className="mt-2">
        <a href={APP_STORE} target="_blank" rel="noreferrer" className={buttonClasses({ variant: 'secondary' })}>
          Abrir na App Store
        </a>
      </div>
    </>,
    <>
      Copie o widget:
      <div className="mt-2">
        <CopyButton label="o widget" value={script} variant="primary">
          Copiar widget
        </CopyButton>
      </div>
    </>,
    <>
      No Scriptable, toque no {b('+')}, segure na tela vazia e escolha {b('Colar')}.
    </>,
    <>
      Toque no {b('play')}: o widget aparece. Depois toque no nome, no alto, e troque para {b('Poupi')}.
    </>,
    <>
      Na tela de início, segure um espaço vazio, toque em {b('Editar')}, {b('Adicionar Widget')} e escolha {b('Scriptable')} no tamanho que quiser.
    </>,
    <>
      Segure o widget novo, toque em {b('Editar Widget')} e, em {b('Script')}, escolha {b('Poupi')}.
    </>,
  ]
  return (
    <Sheet open onClose={onClose} title="Colocar no iPhone">
      <div className="flex flex-col gap-5">
        <p className="text-base text-p-ink-2">Faça no próprio iPhone. O widget copiado abre só os seus números: não mande para ninguém.</p>
        <Steps steps={steps} />
        <p role="status" className="flex items-center gap-2 rounded-ctl bg-p-surface-2 px-3 py-3 text-base font-medium">
          <CheckCircle size={22} weight="fill" aria-hidden className={connected ? 'text-p-in' : 'text-p-ink-2'} />
          {connected ? 'O iPhone já falou com o Poupi.' : 'Esperando o iPhone.'}
        </p>
        <Button size="lg" block onClick={onClose}>
          Fechar
        </Button>
      </div>
    </Sheet>
  )
}
