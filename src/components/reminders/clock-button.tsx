'use client'

// O despertador do próprio iPhone, que toca mesmo no silencioso. Site não cria alarme: quem cria é um atalho dele,
// montado uma vez no app Atalhos, que recebe a hora.
import { useState } from 'react'
import { AlarmIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Sheet } from '@/components/ui/sheet'
import { CopyRow, Steps } from '@/components/settings/guide-parts'
import { clockOf } from '@/lib/domain/reminders'

const NAME = 'Poupi Despertador'

// O Relógio só guarda a hora, sem o dia: vale para as próximas 24 horas.
export function ClockButton({ at, now }: { at: string; now: Date }) {
  const [guide, setGuide] = useState(false)
  const fits = Date.parse(at) - now.getTime() < 24 * 60 * 60_000
  const b = (t: string) => <strong className="font-semibold text-p-ink">{t}</strong>
  return (
    <div className="flex flex-col gap-1">
      {fits ? (
        <a href={`shortcuts://run-shortcut?name=${encodeURIComponent(NAME)}&input=text&text=${encodeURIComponent(clockOf(at))}`} className={buttonClasses({ variant: 'secondary', block: true })}>
          <AlarmIcon size={18} weight="fill" aria-hidden />
          Pôr no Relógio do iPhone
        </a>
      ) : (
        <p className="text-sm text-p-ink-2">O Relógio do iPhone só aceita alarme para as próximas 24 horas.</p>
      )}
      <Button variant="ghost" size="sm" className="max-lg:h-11" onClick={() => setGuide(true)}>
        Preparar o atalho (uma vez só)
      </Button>
      <Sheet open={guide} onClose={() => setGuide(false)} title="Despertador do iPhone" stacked>
        <div className="flex flex-col gap-5 pb-2">
          <p className="text-base text-p-ink-2">Este toca mesmo com o iPhone no silencioso.</p>
          <Steps
            steps={[
              <>
                No app {b('Atalhos')}, toque no {b('+')}.
              </>,
              <>
                Busque {b('alarme')} e adicione a ação {b('Criar Alarme')}.
              </>,
              <>
                Toque na hora que aparece na ação e escolha {b('Entrada do Atalho')}.
              </>,
              <>
                Troque o nome do atalho para:
                <CopyRow label="o nome do atalho" value={NAME} />
              </>,
              <>Volte aqui e toque em {b('Pôr no Relógio do iPhone')}.</>,
            ]}
          />
          <Button size="lg" block onClick={() => setGuide(false)}>
            Fechar
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
