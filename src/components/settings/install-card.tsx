'use client'

import { useEffect, useState } from 'react'
import { CheckCircle } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { Card } from '@/components/ui/section'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Tab = 'iphone' | 'computador'

const STEPS: Record<Tab, string[]> = {
  iphone: [
    'Abra o Poupi no Safari (outros navegadores do iPhone não instalam).',
    'Toque no botão Compartilhar, na barra de baixo.',
    'Escolha "Adicionar à Tela de Início" e confirme em Adicionar.',
  ],
  computador: [
    'Abra o Poupi no Chrome.',
    'Clique no ícone de instalar, no fim da barra de endereço. Se ele não aparecer, abra o menu do Chrome.',
    'Escolha "Instalar Poupi" e confirme.',
  ],
}

// Instalar o app: passo a passo por aparelho, botão direto quando o navegador oferece e aviso se já está instalado.
export function InstallCard() {
  const [tab, setTab] = useState<Tab>('computador')
  const [installed, setInstalled] = useState(false)
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setInstalled(standalone)
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) setTab('iphone')
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setPrompt(e as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  async function installNow() {
    if (!prompt) return
    await prompt.prompt()
    await prompt.userChoice
    setPrompt(null)
  }

  return (
    <Card title="Instalar o app">
      {installed ? (
        <p className="flex items-center gap-2 text-base">
          <CheckCircle size={20} weight="fill" className="text-p-in" aria-hidden />
          App instalado neste aparelho
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <Segmented
            aria-label="Aparelho"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'iphone', label: 'iPhone' },
              { value: 'computador', label: 'Computador' },
            ]}
          />
          <ol className="flex flex-col gap-2.5">
            {STEPS[tab].map((s, i) => (
              <li key={s} className="flex gap-3 text-base">
                <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-pill bg-p-brand text-sm font-semibold text-p-brand-ink">
                  {i + 1}
                </span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
          {prompt && (
            <div>
              <Button onClick={installNow}>Instalar agora</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
