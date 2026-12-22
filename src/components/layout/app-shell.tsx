'use client'

import { useBankSync } from '@/lib/client/use-bank-sync'
import { useContinueNote } from '@/lib/client/use-continue-note'
import { useRealtime } from '@/lib/client/use-realtime'
import { MobileBottomBar, MobileTopBar } from './mobile-nav'
import { TransactionDetailProvider } from '@/components/transactions/detail-provider'
import { ReminderProvider } from '@/components/reminders/reminder-provider'
import { RegisterProvider } from './register-provider'
import { useScrollMemory } from './scroll-memory'
import { Sidebar } from './sidebar'

// Casca do app: barra lateral (computador), barras de cima e de baixo (celular), tempo real e a folha Registrar.
export function AppShell({ children }: { children: React.ReactNode }) {
  useRealtime()
  useBankSync()
  useContinueNote()
  useScrollMemory()
  return (
    <RegisterProvider>
      <TransactionDetailProvider>
      <ReminderProvider>
      <a
        href="#conteudo"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-[80] focus-visible:rounded-ctl focus-visible:bg-p-brand focus-visible:px-4 focus-visible:py-2 focus-visible:text-p-brand-ink"
      >
        Ir para o conteúdo
      </a>
      <Sidebar />
      <MobileTopBar />
      <main id="conteudo" className="lg:min-h-dvh lg:pl-[240px]">
        <div className="mx-auto w-full max-w-page px-4 pb-[calc(64px+env(safe-area-inset-bottom)+16px)] pt-4 lg:px-8 lg:pb-12 lg:pt-8">{children}</div>
      </main>
      <MobileBottomBar />
      </ReminderProvider>
      </TransactionDetailProvider>
    </RegisterProvider>
  )
}
