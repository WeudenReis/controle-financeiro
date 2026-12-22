'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Plus } from '@phosphor-icons/react'
import { createBoard, deleteBoard, renameBoard } from '@/components/board/board-actions'
import { Kanban } from '@/components/board/kanban'
import { Menu, type MenuEntry } from '@/components/board/menu'
import { NameSheet } from '@/components/board/name-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Select } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { plural } from '@/lib/client/format'

export function BoardView() {
  const { data, error, isLoading, createColumn } = useSnapshot()
  const router = useRouter()
  const params = useSearchParams()
  const [dialog, setDialog] = useState<'new' | 'rename' | 'delete' | null>(null)

  if (error && !data) {
    return (
      <PageShell title="Quadro">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar o quadro" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }
  if (isLoading || !data) {
    return (
      <PageShell title="Quadro">
        <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-72 w-[86vw] shrink-0 lg:w-auto lg:flex-1" />
          <Skeleton className="h-72 w-[86vw] shrink-0 lg:w-auto lg:flex-1" />
          <Skeleton className="hidden h-72 lg:block lg:flex-1" />
        </div>
      </PageShell>
    )
  }

  const boards = data.boards
  const board = boards.find((b) => b.id === params.get('b')) ?? boards[0]
  const go = (id: string) => router.replace(`/board?b=${id}`, { scroll: false })

  if (!board) {
    return (
      <PageShell title="Quadro">
        <div className="p-card">
          <EmptyState icon="Kanban" title="Nenhum quadro" text="Crie um quadro para organizar seus planos.">
            <Button onClick={() => setDialog('new')}>Novo quadro</Button>
          </EmptyState>
        </div>
        <NameSheet open={dialog === 'new'} title="Novo quadro" label="Nome do quadro" confirmLabel="Criar quadro" onClose={() => setDialog(null)} onSubmit={onCreate} />
      </PageShell>
    )
  }

  async function onCreate(name: string) {
    setDialog(null)
    const id = await createBoard(name)
    if (id) {
      go(id)
      toast.success('Quadro criado')
    }
  }

  const menu: MenuEntry[] = [
    { kind: 'item', key: 'new', label: 'Novo quadro', onSelect: () => setDialog('new') },
    { kind: 'item', key: 'ren', label: 'Renomear quadro', onSelect: () => setDialog('rename') },
    {
      kind: 'item',
      key: 'del',
      label: 'Apagar quadro',
      danger: true,
      onSelect: () => (boards.length <= 1 ? toast.error('Este é o único quadro e não pode ser apagado. Crie outro antes.') : setDialog('delete')),
    },
  ]
  const cards = board.columns.reduce((n, c) => n + c.cards.length, 0)

  const action = (
    <>
      <Select aria-label="Quadro" value={board.id} onChange={(e) => go(e.target.value)} className="min-w-0 flex-1 lg:w-56 lg:flex-none">
        {boards.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </Select>
      <Menu label="Opções do quadro" items={menu} className="!flex-none" />
    </>
  )

  return (
    <PageShell title="Quadro" action={action} actionOnMobile>
      <div>
        {board.columns.length === 0 ? (
          <div className="p-card">
            <EmptyState icon="Kanban" title="Este quadro não tem colunas" text="Crie a primeira coluna para começar a colocar cartões.">
              <Button onClick={() => createColumn(board.id, 'A fazer').catch(() => undefined)}>
                <Plus size={18} weight="bold" aria-hidden />
                Adicionar coluna
              </Button>
            </EmptyState>
          </div>
        ) : (
          <Kanban key={board.id} board={board} />
        )}
      </div>

      <NameSheet open={dialog === 'new'} title="Novo quadro" label="Nome do quadro" confirmLabel="Criar quadro" onClose={() => setDialog(null)} onSubmit={onCreate} />
      <NameSheet
        open={dialog === 'rename'}
        title="Renomear quadro"
        label="Nome do quadro"
        initial={board.name}
        confirmLabel="Salvar nome"
        onClose={() => setDialog(null)}
        onSubmit={(name) => {
          setDialog(null)
          renameBoard(board.id, name).then((ok) => ok && toast.success('Quadro renomeado'))
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Apagar o quadro ${board.name}?`}
        message={`${board.columns.length} ${plural(board.columns.length, 'coluna', 'colunas')} e ${cards} ${plural(cards, 'cartão', 'cartões')} somem junto. Isso não pode ser desfeito.`}
        confirmLabel="Apagar quadro"
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          const other = boards.find((b) => b.id !== board.id)
          setDialog(null)
          if (await deleteBoard(board.id)) {
            if (other) go(other.id)
            toast.success('Quadro apagado')
          }
        }}
      />
    </PageShell>
  )
}
