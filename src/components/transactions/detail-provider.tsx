'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { TransactionSheet } from './detail-sheet'

interface DetailApi {
  // abre a folha de detalhe do lançamento
  open: (id: string) => void
}

const Ctx = createContext<DetailApi | null>(null)

export function useTransactionDetail(): DetailApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTransactionDetail precisa estar dentro do AppShell')
  return v
}

export function TransactionDetailProvider({ children }: { children: React.ReactNode }) {
  const [id, setId] = useState<string | null>(null)
  const open = useCallback((txId: string) => setId(txId), [])
  const close = useCallback(() => setId(null), [])
  const api = useMemo(() => ({ open }), [open])
  return (
    <Ctx.Provider value={api}>
      {children}
      <TransactionSheet txId={id} onClose={close} />
    </Ctx.Provider>
  )
}
