'use client'

import { LockSimple, LockSimpleOpen } from '@phosphor-icons/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Money } from '@/components/ui/money'
import { Pagination } from '@/components/ui/pagination'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { plural, shortDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { vaultView, type VaultView } from '@/lib/domain/vault'

const PAGE = 5
const daysText = (n: number) => `${n} ${plural(n, 'dia', 'dias')} sem tirar`

export function useVault(data: Snapshot | undefined, today: string): VaultView | null {
  return useMemo(() => {
    const boxes = data?.banks.filter((b) => b.invested !== null) ?? []
    if (!data || boxes.length === 0) return null
    const saved = boxes.reduce((s, b) => s + (b.invested ?? 0), 0)
    const known = new Set(boxes.map((b) => b.item_id))
    const view = vaultView(data.transactions, data.vault, saved, today, new Set(data.accounts.filter((a) => !known.has(a.item_id)).map((a) => a.id)))
    // nunca teve nada guardado: ainda não há cofre
    return saved === 0 && view.withdrawals.length === 0 ? null : view
  }, [data, today])
}

// Na capa, embaixo do Guardado
export function VaultLine({ view, onOpen }: { view: VaultView; onOpen: () => void }) {
  const Ico = view.closed ? LockSimple : LockSimpleOpen
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog" className="relative mt-1.5 flex max-w-full items-center gap-1.5 rounded-ctl text-left text-sm text-p-ink-2 transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 hover:text-p-ink">
      <Ico size={16} weight="fill" aria-hidden className="shrink-0 text-p-accent" />
      <span className="truncate">{view.days > 0 ? daysText(view.days) : view.closed ? 'Cofre fechado' : 'Cofre aberto'}</span>
    </button>
  )
}

// O aviso de que saiu dinheiro abre o Início com ?cofre=1: abre a folha e limpa o endereço.
export function VaultLink({ onAsk }: { onAsk: () => void }) {
  return (
    <Suspense fallback={null}>
      <Asked onAsk={onAsk} />
    </Suspense>
  )
}

function Asked({ onAsk }: { onAsk: () => void }) {
  const asked = useSearchParams().has('cofre')
  const router = useRouter()
  useEffect(() => {
    if (!asked) return
    onAsk()
    router.replace('/dashboard', { scroll: false })
  }, [asked, onAsk, router])
  return null
}

export function VaultSheet({ view, open, onClose }: { view: VaultView; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Cofre da caixinha">
      <Body view={view} />
    </Sheet>
  )
}

function Body({ view }: { view: VaultView }) {
  const { closeVault, markWithdrawal } = useSnapshot()
  const [page, setPage] = useState(1)
  const [asking, setAsking] = useState(false)
  const quiet = () => undefined
  const shown = view.withdrawals.slice((page - 1) * PAGE, page * PAGE)

  return (
    <div className="flex flex-col gap-5 pb-2">
      <div>
        <p className="font-serif">
          <span className="p-money-l">{view.days}</span>
          <span className="ml-2 text-[24px]">{plural(view.days, 'dia', 'dias')} sem tirar</span>
        </p>
        <p className="mt-1 text-base text-p-ink-2">
          {view.days > 0 && view.days >= view.record ? 'É o seu recorde' : `Recorde: ${view.record} ${plural(view.record, 'dia', 'dias')}`}
          {view.since && `, fechado desde ${shortDate(view.since)}`}
        </p>
        {view.owed > 0 && (
          <p className="mt-2 text-base text-p-warn">
            Faltam devolver <Money value={view.owed} className="font-medium" />. Já entrou no que o Plano manda guardar.
          </p>
        )}
      </div>

      {view.closed ? (
        <Button variant="secondary" onClick={() => setAsking(true)}>
          <LockSimpleOpen size={18} weight="fill" aria-hidden />
          Abrir o cofre
        </Button>
      ) : (
        <div>
          <Button className="w-full" onClick={() => closeVault(true).then(() => toast.success('Cofre fechado'), quiet)}>
            <LockSimple size={18} weight="fill" aria-hidden />
            Fechar o cofre
          </Button>
          <p className="mt-2 text-sm text-p-ink-2">Fechado, o Poupi avisa quando sair dinheiro e soma a devolução no Plano. O banco continua deixando tirar.</p>
        </div>
      )}

      {view.withdrawals.length > 0 && (
        <section aria-label="Retiradas">
          <h3 className="text-lg font-semibold">Retiradas</h3>
          <ul className="p-divide mt-1">
            {shown.map((w) => (
              <li key={w.id} className="flex items-center gap-3 py-1">
                <div className="min-w-0 flex-1">
                  <Money value={w.amount} className="text-base font-medium" />
                  <p className="text-sm text-p-ink-2">{shortDate(w.date)}</p>
                </div>
                <Checkbox label="Era para tirar" checked={w.meant} onChange={(e) => void markWithdrawal(w.id, e.target.checked).catch(quiet)} aria-label={`Era para tirar: retirada de ${shortDate(w.date)}`} />
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE} total={view.withdrawals.length} onChange={setPage} label="retiradas" />
        </section>
      )}

      <ConfirmDialog
        open={asking}
        title="Abrir o cofre?"
        message={`${view.days > 0 ? `São ${daysText(view.days)}. ` : ''}Aberto, o Poupi para de avisar das retiradas e de cobrar a devolução.`}
        confirmLabel="Abrir"
        cancelLabel="Deixar fechado"
        danger={false}
        onClose={() => setAsking(false)}
        onConfirm={() => closeVault(false).then(() => setAsking(false), quiet)}
      />
    </div>
  )
}
