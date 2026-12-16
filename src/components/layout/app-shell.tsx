'use client'

import { useBankSync } from '@/lib/client/use-bank-sync'
import { useRealtime } from '@/lib/client/use-realtime'
import { MobileBottomBar, MobileTopBar } from './mobile-nav'
import { TransactionDetailProvider } from '@/components/transactions/detail-provider'
import { RegisterProvider } from './register-provider'
import { Sidebar } from './sidebar'

// Casca do app: barra lateral (computador), barras de cima e de baixo (celular), tempo real e a folha Registrar.
export function AppShell({ children }: { children: React.ReactNode }) {
  useRealtime()
  useBankSync()
  return (
    <RegisterProvider>
      <TransactionDetailProvider>
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-ctl focus:bg-p-brand focus:px-4 focus:py-2 focus:text-p-brand-ink"
      >
        Ir para o conteúdo
      </a>
      <Sidebar />
      <MobileTopBar />
      <main id="conteudo" className="min-h-dvh lg:pl-[240px]">
        <div className="mx-auto w-full max-w-page px-4 pb-[calc(64px+env(safe-area-inset-bottom)+16px)] pt-4 lg:px-8 lg:pb-12 lg:pt-8">{children}</div>
      </main>
      <MobileBottomBar />
      </TransactionDetailProvider>
    </RegisterProvider>
  )
}
