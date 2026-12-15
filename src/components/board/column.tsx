'use client'

import { useEffect, useRef, useState } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Plus, X } from '@phosphor-icons/react'
import type { BoardCard, BoardColumn, Goal } from '@/types/finance'
import { Button, IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { CardItem, CardView } from './card-item'
import { Menu, type MenuEntry } from './menu'

export const colDndId = (id: string) => `col:${id}`

interface ColumnProps {
  column: BoardColumn
  // cartões já na ordem da tela (inclui o que está sendo arrastado para cá)
  cards: BoardCard[]
  index: number
  total: number
  allColumns: BoardColumn[]
  goals: Map<string, Goal>
  today: string
  isLast: boolean
  flashIds: Set<string>
  onOpenCard: (id: string) => void
  onMoveCard: (cardId: string, columnId: string) => void
  onDeleteCard: (card: BoardCard) => void
  onAddCard: (columnId: string, title: string) => void
  onRename: (columnId: string, name: string) => void
  onMoveColumn: (columnId: string, dir: -1 | 1) => void
  onDeleteColumn: (column: BoardColumn) => void
}

export function Column(p: ColumnProps) {
  const { column, cards } = p
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: colDndId(column.id), data: { type: 'column' } })
  const [renaming, setRenaming] = useState(false)

  const items: MenuEntry[] = [
    { kind: 'item', key: 'ren', label: 'Renomear', onSelect: () => setRenaming(true) },
    { kind: 'item', key: 'l', label: 'Mover para a esquerda', disabled: p.index === 0, onSelect: () => p.onMoveColumn(column.id, -1) },
    { kind: 'item', key: 'r', label: 'Mover para a direita', disabled: p.index === p.total - 1, onSelect: () => p.onMoveColumn(column.id, 1) },
    { kind: 'item', key: 'del', label: 'Apagar', danger: true, onSelect: () => p.onDeleteColumn(column) },
  ]

  return (
    <section
      ref={setNodeRef}
      data-col
      aria-label={`Coluna ${column.name}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex max-h-[calc(100dvh-17rem)] min-h-[200px] w-[86vw] max-w-[360px] shrink-0 snap-start flex-col rounded-card bg-p-surface-2 lg:max-h-[calc(100dvh-12rem)] lg:w-auto lg:min-w-[250px] lg:max-w-none lg:flex-1',
        isDragging && 'opacity-40',
      )}
    >
      <header className="flex shrink-0 items-center gap-1 pl-4 pr-1 pt-1">
        {renaming ? (
          <RenameInline initial={column.name} onDone={(name) => { setRenaming(false); if (name && name !== column.name) p.onRename(column.id, name) }} />
        ) : (
          <h3
            ref={setActivatorNodeRef}
            className="flex min-h-[44px] min-w-0 flex-1 cursor-grab items-center gap-2 rounded-ctl text-base font-semibold outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-p-brand"
            {...attributes}
            {...listeners}
            role="group"
            tabIndex={0}
            aria-label={`Coluna ${column.name}, ${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}. Espaço move a coluna.`}
          >
            <span className="truncate">{column.name}</span>
            <span className="shrink-0 rounded-pill bg-p-surface px-2 text-sm font-medium tabular-nums text-p-ink-2" aria-hidden>
              {cards.length}
            </span>
          </h3>
        )}
        <Menu label={`Ações da coluna ${column.name}`} items={items} />
      </header>

      <CardList column={column} cards={cards} p={p} />
      <AddCard columnId={column.id} onAdd={p.onAddCard} />
    </section>
  )
}

function CardList({ column, cards, p }: { column: BoardColumn; cards: BoardCard[]; p: ColumnProps }) {
  // a lista inteira também é área de soltar (coluna vazia)
  const { setNodeRef, isOver } = useDroppable({ id: `drop:${column.id}`, data: { type: 'list', columnId: column.id } })
  return (
    <div ref={setNodeRef} className="min-h-[72px] flex-1 overflow-y-auto overscroll-contain px-2 pb-2 pt-1">
      <SortableContext id={column.id} items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-[56px] flex-col gap-2">
          {cards.length === 0 && (
            <p className={cn('flex min-h-[72px] items-center justify-center rounded-ctl border border-dashed border-p-field px-3 text-center text-base text-p-ink-2', isOver && 'bg-p-surface')}>
              Solte um cartão aqui
            </p>
          )}
          {cards.map((c) => (
            <CardItem
              key={c.id}
              card={c}
              goal={c.goal_id ? p.goals.get(c.goal_id) : null}
              overdue={!!c.due_date && c.due_date < p.today && !p.isLast}
              columns={p.allColumns}
              flash={p.flashIds.has(c.id)}
              onOpen={p.onOpenCard}
              onMove={p.onMoveCard}
              onDelete={p.onDeleteCard}
            />
          ))}
        </div>
      </SortableContext>
    </div>
  )
}

function RenameInline({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(initial)
  const done = useRef(false)
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    onDone(save ? v.trim() : null)
  }
  return (
    <input
      autoFocus
      aria-label="Novo nome da coluna"
      value={v}
      maxLength={60}
      onChange={(e) => setV(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        if (e.key === 'Escape') {
          e.stopPropagation()
          finish(false)
        }
      }}
      className="mt-0.5 h-11 min-w-0 flex-1 rounded-ctl border border-p-field bg-p-surface px-3 text-base font-semibold text-p-ink"
    />
  )
}

// Campo no pé da coluna: Enter cria e continua aberto para o próximo; Esc fecha
function AddCard({ columnId, onAdd }: { columnId: string; onAdd: (columnId: string, title: string) => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: false })
  }, [open])

  if (!open) {
    return (
      <div className="shrink-0 px-2 pb-2">
        <Button variant="ghost" block className="justify-start" onClick={() => setOpen(true)}>
          <Plus size={18} weight="bold" aria-hidden />
          Adicionar cartão
        </Button>
      </div>
    )
  }
  const submit = () => {
    const t = title.trim()
    if (!t) return
    onAdd(columnId, t)
    setTitle('')
    input.current?.focus()
  }
  return (
    <div
      ref={wrap}
      className="flex shrink-0 flex-col gap-2 px-2 pb-2"
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node) && !title.trim()) setOpen(false)
      }}
    >
      <input
        ref={input}
        value={title}
        maxLength={160}
        aria-label="Título do novo cartão"
        placeholder="Título do cartão"
        enterKeyHint="done"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') {
            e.stopPropagation()
            setTitle('')
            setOpen(false)
          }
        }}
        className="h-11 w-full rounded-ctl border border-p-field bg-p-surface px-3 text-p-ink placeholder:text-p-ink-2"
      />
      <div className="flex items-center gap-1">
        <Button onClick={submit} disabled={!title.trim()}>
          Adicionar
        </Button>
        <IconButton aria-label="Fechar" onClick={() => { setTitle(''); setOpen(false) }}>
          <X size={20} weight="bold" aria-hidden />
        </IconButton>
      </div>
    </div>
  )
}

// Coluna que acompanha o mouse ou o dedo ao reordenar colunas
export function ColumnPreview({ column, cards, goals }: { column: BoardColumn; cards: BoardCard[]; goals: Map<string, Goal> }) {
  return (
    <section className="flex max-h-[60dvh] w-[300px] flex-col rounded-card bg-p-surface-2 shadow-float" aria-hidden>
      <header className="flex min-h-[44px] items-center gap-2 px-4 pt-1 text-base font-semibold">
        <span className="truncate">{column.name}</span>
        <span className="rounded-pill bg-p-surface px-2 text-sm font-medium tabular-nums text-p-ink-2">{cards.length}</span>
      </header>
      <div className="flex flex-col gap-2 overflow-hidden px-2 pb-2 pt-1">
        {cards.slice(0, 4).map((c) => (
          <CardView key={c.id} card={c} goal={c.goal_id ? goals.get(c.goal_id) : null} />
        ))}
      </div>
    </section>
  )
}
