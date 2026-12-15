'use client'

import { forwardRef } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarBlank, TextAlignLeft } from '@phosphor-icons/react'
import type { BoardCard, BoardColumn, Goal } from '@/types/finance'
import { Icon } from '@/components/ui/icon'
import { Money } from '@/components/ui/money'
import { shortDate } from '@/lib/client/format'
import { cn } from '@/lib/utils'
import { labelOf } from './labels'
import { Menu, type MenuEntry } from './menu'

interface ViewProps extends React.HTMLAttributes<HTMLDivElement> {
  card: BoardCard
  goal?: Goal | null
  overdue?: boolean
  menu?: React.ReactNode
  floating?: boolean
  ghost?: boolean
  flash?: boolean
}

// Aparência do cartão (também usada no cartão que acompanha o dedo ou o mouse)
export const CardView = forwardRef<HTMLDivElement, ViewProps>(function CardView(
  { card, goal, overdue, menu, floating, ghost, flash, className, ...rest },
  ref,
) {
  const label = labelOf(card.label)
  const hasMeta = card.amount !== null || !!card.due_date || !!goal || !!card.notes
  return (
    <div
      ref={ref}
      className={cn(
        'group relative rounded-ctl border border-p-line bg-p-surface py-3 pl-3 pr-12 text-left outline-none',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p-brand',
        floating ? 'cursor-grabbing shadow-float' : 'cursor-pointer hover:border-p-field',
        ghost && 'opacity-40',
        flash && 'p-anim-flash',
        className,
      )}
      {...rest}
    >
      {label && <span role="img" aria-label={`Cor ${label.name.toLowerCase()}`} className={cn('mb-2 block h-1.5 w-8 rounded-pill', label.bg)} />}
      <p className="break-words text-base font-medium">{card.title}</p>
      {hasMeta && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-p-ink-2">
          {card.amount !== null && <Money value={card.amount} className="font-medium text-p-ink" />}
          {card.due_date && (
            <span className={cn('inline-flex items-center gap-1', overdue && 'font-medium text-p-warn')}>
              <CalendarBlank size={16} weight={overdue ? 'fill' : 'regular'} aria-hidden />
              <span className="sr-only">{overdue ? 'Venceu em ' : 'Para '}</span>
              {shortDate(card.due_date)}
            </span>
          )}
          {goal && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
              <Icon name={goal.icon} size={16} />
              <span className="sr-only">Meta </span>
              <span className="truncate">{goal.name}</span>
            </span>
          )}
          {card.notes && (
            <span className="inline-flex items-center" title="Tem anotação">
              <TextAlignLeft size={16} weight="fill" aria-hidden />
              <span className="sr-only">Tem anotação</span>
            </span>
          )}
        </div>
      )}
      {menu && <div className="absolute right-1 top-1 lg:opacity-0 lg:transition-opacity lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">{menu}</div>}
    </div>
  )
})

interface ItemProps {
  card: BoardCard
  goal?: Goal | null
  overdue: boolean
  columns: BoardColumn[]
  flash?: boolean
  onOpen: (id: string) => void
  onMove: (cardId: string, columnId: string) => void
  onDelete: (card: BoardCard) => void
}

export function CardItem({ card, goal, overdue, columns, flash, onOpen, onMove, onDelete }: ItemProps) {
  // cartão recém-criado ainda sem id do servidor: não arrasta nem abre até o servidor responder
  const pending = card.id.startsWith('tmp-')
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, data: { type: 'card' }, disabled: pending })

  const items: MenuEntry[] = [
    { kind: 'item', key: 'edit', label: 'Editar', onSelect: () => onOpen(card.id) },
    { kind: 'heading', key: 'h', label: 'Mover para' },
    ...columns.map<MenuEntry>((c) => ({ kind: 'item', key: c.id, label: c.name, current: c.id === card.column_id, disabled: c.id === card.column_id, onSelect: () => onMove(card.id, c.id) })),
    { kind: 'item', key: 'del', label: 'Apagar', danger: true, onSelect: () => onDelete(card) },
  ]

  return (
    <CardView
      ref={setNodeRef}
      card={card}
      goal={goal}
      overdue={overdue}
      ghost={isDragging}
      flash={flash}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      menu={pending ? null : <Menu label={`Ações do cartão ${card.title}`} items={items} />}
      {...attributes}
      {...listeners}
      role="group"
      onClick={() => !pending && onOpen(card.id)}
      onKeyDown={(e) => {
        // Enter abre; Espaço pega o cartão (sensor de teclado)
        if (pending) return
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault()
          onOpen(card.id)
          return
        }
        listeners?.onKeyDown?.(e)
      }}
    />
  )
}
