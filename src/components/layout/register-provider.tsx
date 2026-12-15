'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { TransactionType } from '@/types/finance'
import { RegisterSheet, type RegisterPrefill, type RegisterStart } from '@/components/transactions/register-sheet'

interface RegisterApi {
  // abre a folha "Registrar" já no tipo (sem argumento: pergunta Gasto ou Ganho extra)
  // `prefill` abre já preenchido (carteira, valor, categoria, descrição); sem ele, a folha começa limpa
  open: (type?: TransactionType, prefill?: RegisterPrefill) => void
}

const Ctx = createContext<RegisterApi | null>(null)

export function useRegister(): RegisterApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useRegister precisa estar dentro do AppShell')
  return v
}

export function RegisterProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; start: RegisterStart; prefill?: RegisterPrefill }>({ open: false, start: 'choose' })
  const open = useCallback((type?: TransactionType, prefill?: RegisterPrefill) => setState({ open: true, start: type ?? 'choose', prefill }), [])
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), [])
  const api = useMemo(() => ({ open }), [open])

  // Atalhos do app instalado (segurar o ícone): /dashboard?registrar=gasto | ganho
  useEffect(() => {
    const url = new URL(window.location.href)
    const ask = url.searchParams.get('registrar')
    if (ask !== 'gasto' && ask !== 'ganho') return
    url.searchParams.delete('registrar')
    window.history.replaceState(window.history.state, '', url)
    open(ask === 'gasto' ? 'despesa' : 'receita')
  }, [open])

  return (
    <Ctx.Provider value={api}>
      {children}
      <RegisterSheet open={state.open} start={state.start} prefill={state.prefill} onClose={close} />
    </Ctx.Provider>
  )
}
