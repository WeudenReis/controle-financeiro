'use client'

import { useMemo, useRef, useState } from 'react'
import { mutate } from 'swr'
import { ArrowsClockwise, Plus } from '@phosphor-icons/react'
import type { BankItem, Snapshot, SyncSummary } from '@/types/finance'
import { BankBlock } from '@/components/accounts/bank-block'
import { WalletsBlock } from '@/components/accounts/wallets-block'
import { BankOptionsSheet } from '@/components/accounts/bank-options-sheet'
import { openPluggyWidget } from '@/components/accounts/pluggy-widget'
import { PageShell } from '@/components/layout/page-shell'
import { useRegister } from '@/components/layout/register-provider'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { BigMoney, Money } from '@/components/ui/money'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { plural } from '@/lib/client/format'
import { accountsNow, nextRead, whenLabel } from '@/lib/domain/bank-reads'
import { useNow } from '@/lib/client/relative-time'
import { SNAPSHOT_KEY, useSnapshot } from '@/lib/client/use-snapshot'
import { cn } from '@/lib/utils'

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : 'Não foi possível concluir. Tente de novo.'
}

// Frase do aviso depois de buscar os bancos: "12 lançamentos novos", "Reconecte: Nubank",
// "Nada novo. O banco atualiza hoje às 19h20" (ninguém adianta a leitura do Meu Pluggy).
export function syncMessage(s: SyncSummary, banks: BankItem[] = [], now = Date.now()): { text: string; problem: boolean } {
  const parts: string[] = []
  if (s.imported > 0) parts.push(`${s.imported} ${plural(s.imported, 'lançamento novo', 'lançamentos novos')}`)
  else if (s.updated > 0) parts.push(`${s.updated} ${plural(s.updated, 'lançamento atualizado', 'lançamentos atualizados')}`)
  if (s.reconnect.length > 0) parts.push(`Reconecte: ${s.reconnect.join(', ')}`)
  if (s.errors.length > 0) parts.push(s.errors[0])
  if (parts.length === 0) {
    const next = nextRead(banks, now)
    parts.push('Nada novo')
    if (next) parts.push(`O banco atualiza ${whenLabel(next, now)}`)
  }
  return { text: parts.join('. '), problem: s.reconnect.length > 0 || s.errors.length > 0 }
}

export function AccountsView() {
  const { data, error, isLoading } = useSnapshot()
  const register = useRegister()
  const now = useNow()

  const [busy, setBusy] = useState<string | null>(null) // 'sync' | 'connect' | itemId
  const [options, setOptions] = useState<BankItem | null>(null)
  const registering = useRef(false)

  const banks = data?.banks ?? []
  const accounts = useMemo(() => (data ? accountsNow(data.accounts, data.banks, data.transactions) : []), [data])

  const totals = useMemo(() => {
    let bank = 0
    let cards = 0
    let hasCards = false
    for (const a of accounts) {
      if (a.type === 'BANK') bank += a.balance
      else {
        cards += a.balance
        hasCards = true
      }
    }
    const invested = banks.some((b) => b.invested !== null) ? banks.reduce((sum, b) => sum + (b.invested ?? 0), 0) : null
    return { bank, cards, hasCards, invested }
  }, [accounts, banks])

  async function syncNow() {
    setBusy('sync')
    try {
      const summary = await api.openFinance.sync({ force: true })
      const snap = await mutate<Snapshot>(SNAPSHOT_KEY)
      const m = syncMessage(summary, snap?.banks)
      if (m.problem) toast.error(m.text)
      else toast.success(m.text)
    } catch (e) {
      toast.error(messageOf(e))
    } finally {
      setBusy(null)
    }
  }

  // Sem itemId conecta um banco novo; com itemId reabre aquele banco para renovar a autorização.
  async function connect(bank?: BankItem) {
    setBusy(bank?.item_id ?? 'connect')
    registering.current = false
    try {
      const { accessToken } = await api.openFinance.connectToken(bank?.item_id)
      await openPluggyWidget(
        accessToken,
        {
          onSuccess: (itemId, connectorName) => {
            registering.current = true
            api.openFinance
              .registerItem(itemId, bank?.name ?? connectorName)
              .then(async (summary) => {
                await mutate(SNAPSHOT_KEY)
                const m = syncMessage(summary)
                const prefix = bank ? 'Banco reconectado' : 'Banco conectado'
                if (m.problem) toast.error(`${prefix}. ${m.text}`)
                else toast.success(`${prefix}. ${m.text}`)
              })
              .catch((e) => toast.error(messageOf(e)))
              .finally(() => {
                registering.current = false
                setBusy(null)
              })
          },
          onError: (message) => {
            toast.error(message)
            setBusy(null)
          },
          // fechar o widget sem concluir só solta o botão; se já está registrando, quem solta é o fim do registro
          onClose: () => {
            if (!registering.current) setBusy(null)
          },
        },
        bank?.item_id,
      )
    } catch (e) {
      toast.error(messageOf(e))
      setBusy(null)
    }
  }

  async function disconnect(bank: BankItem, purge: boolean): Promise<boolean> {
    try {
      await api.openFinance.removeItem(bank.item_id, purge)
      await mutate(SNAPSHOT_KEY)
      setOptions(null)
      toast.success(purge ? `${bank.name} desconectado e lançamentos apagados` : `${bank.name} desconectado`)
      return true
    } catch (e) {
      toast.error(messageOf(e))
      return false
    }
  }

  const configured = data?.pluggy_configured ?? false

  const actions = configured ? (
    <>
      <Button variant="secondary" onClick={syncNow} loading={busy === 'sync'} disabled={busy !== null && busy !== 'sync'}>
        {busy !== 'sync' && <ArrowsClockwise size={18} weight="fill" aria-hidden />}
        Atualizar agora
      </Button>
      <Button onClick={() => connect()} loading={busy === 'connect'} disabled={busy !== null && busy !== 'connect'}>
        {busy !== 'connect' && <Plus size={18} weight="bold" aria-hidden />}
        Conectar banco
      </Button>
    </>
  ) : undefined

  if (error && !data) {
    return (
      <PageShell title="Contas">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar as contas" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  if (isLoading || !data) {
    return (
      <PageShell title="Contas">
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </PageShell>
    )
  }

  if (!configured) {
    return (
      <PageShell title="Contas">
        <div className="p-card">
          <EmptyState
            icon="Bank"
            title="Os bancos ainda não estão configurados"
            text="Faltam as chaves da Pluggy no servidor (PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET). Os lançamentos manuais funcionam normalmente sem elas."
          >
            <Button onClick={() => register.open('despesa')}>Registrar gasto</Button>
          </EmptyState>
        </div>
        <div className="mt-4 lg:mt-6">
          <WalletsBlock wallets={data.wallets} />
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell
      title="Contas"
      action={actions}
      actionOnMobile
      cover={
        banks.length > 0 ? (
          <section aria-label="Resumo" className="flex flex-col gap-4 pt-4 lg:flex-row lg:items-end lg:gap-16 lg:pt-0">
            <div>
              <p className="text-base text-p-ink-2">Saldo em conta</p>
              <BigMoney value={totals.bank} className={cn('p-money-xl mt-1 block', totals.bank < 0 && 'text-p-out')} />
            </div>
            {(totals.invested !== null || totals.hasCards) && (
              <dl className="flex gap-x-10 border-t border-p-line pt-3 lg:border-0 lg:pb-2 lg:pt-0">
                {totals.invested !== null && (
                  <div>
                    <dt className="text-sm text-p-ink-2">Guardado</dt>
                    <dd>
                      <Money value={totals.invested} className="text-lg font-medium" />
                    </dd>
                  </div>
                )}
                {totals.hasCards && (
                  <div>
                    <dt className="text-sm text-p-ink-2">Fatura aberta dos cartões</dt>
                    <dd>
                      <Money value={totals.cards} className="text-lg font-medium" />
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </section>
        ) : undefined
      }
    >
      {banks.length === 0 ? (
        <div className="flex flex-col gap-4 lg:gap-6">
        <div className="p-card">
          <EmptyState icon="Bank" title="Nenhum banco conectado" text="Conecte um banco e os lançamentos, o saldo e a fatura do cartão entram sozinhos.">
            <Button onClick={() => connect()} loading={busy === 'connect'}>
              <Plus size={18} weight="bold" aria-hidden />
              Conectar banco
            </Button>
          </EmptyState>
        </div>
        <WalletsBlock wallets={data.wallets} />
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:gap-6">
          <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
            {banks.map((b) => (
              <BankBlock
                key={b.item_id}
                bank={b}
                accounts={accounts.filter((a) => a.item_id === b.item_id)}
                now={now}
                busy={busy === b.item_id}
                onReconnect={() => connect(b)}
                onOptions={() => setOptions(b)}
              />
            ))}
          </div>

          <WalletsBlock wallets={data.wallets} />
        </div>
      )}

      <BankOptionsSheet bank={options} onClose={() => setOptions(null)} onReconnect={(b) => void connect(b)} onDisconnect={disconnect} />
    </PageShell>
  )
}
