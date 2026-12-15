'use client'

import { useState } from 'react'
import { CheckCircle, Copy } from '@phosphor-icons/react'
import useSWR from 'swr'
import type { Wallet } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Select } from '@/components/ui/field'
import { Card } from '@/components/ui/section'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { fullDateTime } from '@/lib/client/relative-time'
import { formatBRL } from '@/lib/domain/money'

// Compras por aproximação registradas pelo app Atalhos do iPhone (automação "Carteira").
// O código aparece uma vez só, ao gerar: o servidor guarda apenas o hash.
export function ShortcutCard({ wallets, rev }: { wallets: Wallet[]; rev: number }) {
  // o rev na chave atualiza o estado quando a primeira compra chega
  const { data, mutate } = useSWR(['shortcut', rev], () => api.shortcut.get(), { keepPreviousData: true })
  const info = data?.shortcut ?? null
  const [walletId, setWalletId] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<'novo' | 'desligar' | null>(null)
  const wallet = wallets.find((w) => w.id === (info?.wallet_id ?? walletId)) ?? wallets[0]

  async function generate() {
    if (!wallet) return
    setBusy(true)
    try {
      const r = await api.shortcut.create(wallet.id)
      setCode(r.code)
      await mutate({ shortcut: r.shortcut }, { revalidate: false })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível gerar o código.')
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  async function turnOff() {
    try {
      await api.shortcut.remove()
      await mutate({ shortcut: null }, { revalidate: false })
      toast.success('Atalho desligado')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível desligar.')
    } finally {
      setConfirming(null)
    }
  }

  return (
    <Card title="Compras por aproximação">
      <div className="flex flex-col gap-4">
        {!wallet ? (
          <p className="text-base text-p-ink-2">Crie a carteira do cartão em Contas para ligar o registro automático.</p>
        ) : info ? (
          <>
            <p className="flex items-start gap-2 text-base">
              <CheckCircle size={22} weight="fill" aria-hidden className={info.seen_at ? 'shrink-0 text-p-in' : 'shrink-0 text-p-ink-2'} />
              <span>
                {info.last
                  ? `Última compra recebida: ${formatBRL(info.last.amount)} em ${info.last.place}, ${fullDateTime(info.last.at)}.`
                  : info.seen_at
                    ? `Conectado ao ${wallet.name}. Esperando a primeira compra.`
                    : 'Código gerado. Falta configurar o app Atalhos no iPhone.'}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setConfirming('novo')}>
                Gerar outro código
              </Button>
              <Button variant="ghost" className="text-p-out" onClick={() => setConfirming('desligar')}>
                Desligar
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-base text-p-ink-2">Pagou com o {wallet.name} no iPhone, o Poupi registra o valor e o lugar sozinho.</p>
            {wallets.length > 1 && (
              <Field label="Carteira">
                {(p) => (
                  <Select {...p} value={wallet.id} onChange={(e) => setWalletId(e.target.value)}>
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            <div>
              <Button onClick={generate} loading={busy}>
                Configurar no iPhone
              </Button>
            </div>
          </>
        )}
      </div>

      {code && wallet && <Guide code={code} wallet={wallet.name} connected={!!info?.seen_at} onClose={() => setCode(null)} />}
      <ConfirmDialog
        open={confirming === 'novo'}
        title="Gerar outro código?"
        message="O código que está no iPhone para de funcionar até você trocar pelo novo."
        confirmLabel="Gerar outro código"
        onConfirm={generate}
        onClose={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'desligar'}
        title="Desligar o registro automático?"
        message="As compras já registradas continuam. As próximas deixam de entrar sozinhas."
        confirmLabel="Desligar"
        onConfirm={turnOff}
        onClose={() => setConfirming(null)}
      />
    </Card>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 2000)
    } catch {
      toast.error('Não deu para copiar. Segure o texto para copiar à mão.')
    }
  }
  return (
    <div className="mt-2 flex items-center gap-2 rounded-ctl bg-p-surface-2 p-2 pl-3">
      <span className="min-w-0 flex-1 select-all break-all text-sm">{value}</span>
      <Button variant="secondary" onClick={copy} aria-label={`Copiar ${label}`} className="shrink-0">
        {done ? <CheckCircle size={18} weight="fill" aria-hidden /> : <Copy size={18} aria-hidden />}
        {done ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  )
}

function Guide({ code, wallet, connected, onClose }: { code: string; wallet: string; connected: boolean; onClose: () => void }) {
  const url = `${window.location.origin}/api/shortcut/purchase`
  const b = (t: string) => <strong className="font-semibold text-p-ink">{t}</strong>
  const steps: React.ReactNode[] = [
    <>
      Abra o app {b('Atalhos')}, aba {b('Automação')}, e toque no {b('+')}.
    </>,
    <>
      Escolha {b('Carteira')} (em iPhone mais antigo, {b('Transação')}). Marque só o cartão {b(wallet)}, escolha {b('Executar Imediatamente')} e avance.
    </>,
    <>
      Toque em {b('Criar Novo Atalho')} (ou {b('Nova Automação em Branco')}), procure a ação {b('Obter Conteúdo do URL')} e cole este endereço no lugar do URL:
      <CopyRow label="o endereço" value={url} />
    </>,
    <>
      Abra os detalhes da ação (seta ou {b('Mostrar Mais')}). Em método, escolha {b('POST')}. No corpo do pedido, deixe {b('JSON')}.
    </>,
    <>
      Adicione um campo do tipo {b('Texto')} com a chave {b('codigo')} e cole este valor:
      <CopyRow label="o código" value={code} />
    </>,
    <>
      Adicione outro campo {b('Texto')} com a chave {b('valor')}. No valor, escolha {b('Entrada do Atalho')} acima do teclado, toque nela de novo e selecione {b('Valor')}.
    </>,
    <>
      Adicione o último campo {b('Texto')} com a chave {b('lugar')}, do mesmo jeito, selecionando {b('Comerciante')}.
    </>,
    <>
      Toque no {b('play')} para testar e depois em {b('OK')}. Esta tela avisa quando o iPhone falar com o Poupi.
    </>,
  ]
  return (
    <Sheet open onClose={onClose} title="Configurar no iPhone">
      <div className="flex flex-col gap-5">
        <p className="text-base text-p-ink-2">Abra esta tela no próprio iPhone para copiar e colar. O código aparece só agora.</p>
        <ol className="flex flex-col gap-4">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-p-brand text-sm font-semibold text-p-brand-ink">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 pt-0.5 text-base text-p-ink-2">{s}</div>
            </li>
          ))}
        </ol>
        <p role="status" className="flex items-center gap-2 rounded-ctl bg-p-surface-2 px-3 py-3 text-base font-medium">
          <CheckCircle size={22} weight="fill" aria-hidden className={connected ? 'text-p-in' : 'text-p-ink-2'} />
          {connected ? 'Conectado. Agora é só pagar.' : 'Esperando o teste do iPhone.'}
        </p>
        <Button size="lg" block onClick={onClose}>
          Fechar
        </Button>
      </div>
    </Sheet>
  )
}
