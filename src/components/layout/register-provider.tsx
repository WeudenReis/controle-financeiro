'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { TransactionType } from '@/types/finance'
import { RegisterSheet, type RegisterStart } from '@/components/transactions/register-sheet'

interface RegisterApi {
  // abre a folha "Registrar" já no tipo (sem argumento: pergunta Gasto ou Ganho extra)
  open: (type?: TransactionType) => void
}

const Ctx = createContext<RegisterApi | null>(null)

export function useRegister(): RegisterApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useRegister precisa estar dentro do AppShell')
  return v
}

export function RegisterProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; start: RegisterStart }>({ open: false, start: 'choose' })
  const open = useCallback((type?: TransactionType) => setState({ open: true, start: type ?? 'choose' }), [])
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), [])
  const api = useMemo(() => ({ open }), [open])
  return (
    <Ctx.Provider value={api}>
      {children}
      <RegisterSheet open={state.open} start={state.start} onClose={close} />
    </Ctx.Provider>
  )
}
