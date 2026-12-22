'use client'

// Quadro: colunas e cartões com arrastar e soltar (mouse, toque e teclado).
// Durante um arrasto o quadro mostra uma cópia congelada: mudança vinda de outro aparelho só entra ao soltar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { Plus } from '@phosphor-icons/react'
import type { Board, BoardCard, BoardColumn } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/components/ui/toast'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { plural } from '@/lib/client/format'
import { cn } from '@/lib/utils'
import { CardView } from './card-item'
import { CardSheet } from './card-sheet'
import { Column, ColumnPreview, colDndId } from './column'
import { between } from './labels'

interface Layout {
  columns: string[]
  cards: Record<string, string[]>
}

const layoutOf = (b: Board): Layout => ({
  columns: b.columns.map((c) => c.id),
  cards: Object.fromEntries(b.columns.map((c) => [c.id, c.cards.map((k) => k.id)])),
})

const isColId = (id: UniqueIdentifier) => String(id).startsWith('col:')
const isDropId = (id: UniqueIdentifier) => String(id).startsWith('drop:')
const rawCol = (id: UniqueIdentifier) => String(id).replace(/^(col|drop):/, '')

type Active = { type: 'card' | 'column'; id: string } | null

export function Kanban({ board }: { board: Board }) {
  const { data, today, createCard, updateCard, deleteCard, createColumn, updateColumn, deleteColumn } = useSnapshot()
  const goals = useMemo(() => new Map((data?.goals ?? []).map((g) => [g.id, g])), [data])

  const [active, setActive] = useState<Active>(null)
  const [dragLayout, setDragLayout] = useState<Layout | null>(null)
  const layoutRef = useRef<Layout | null>(null)
  const frozen = useRef<Board | null>(null)
  const lastOver = useRef<UniqueIdentifier | null>(null)

  const shown = active && frozen.current ? frozen.current : board
  const live = useMemo(() => layoutOf(shown), [shown])
  const layout = dragLayout ?? live

  const cardMap = useMemo(() => new Map(shown.columns.flatMap((c) => c.cards).map((c) => [c.id, c])), [shown])
  const colMap = useMemo(() => new Map(shown.columns.map((c) => [c.id, c])), [shown])
  const lastColId = shown.columns[shown.columns.length - 1]?.id

  const flash = useFlashIds(useMemo(() => board.columns.flatMap((c) => c.cards.map((k) => k.id)), [board]))

  const [openId, setOpenId] = useState<string | null>(null)
  const [delCard, setDelCard] = useState<BoardCard | null>(null)
  const [delCol, setDelCol] = useState<BoardColumn | null>(null)
  const [addingCol, setAddingCol] = useState(false)

  const setLayout = useCallback((l: Layout | null) => {
    layoutRef.current = l
    setDragLayout(l)
  }, [])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }),
  )

  const containerOf = useCallback((id: UniqueIdentifier, l: Layout): string | null => {
    if (isColId(id) || isDropId(id)) return rawCol(id)
    return l.columns.find((c) => l.cards[c].includes(String(id))) ?? null
  }, [])

  const collision: CollisionDetection = useCallback(
    (args) => {
      if (active?.type === 'column') return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => isColId(c.id)) })
      const l = layoutRef.current
      const pool = args.droppableContainers.filter((c) => !isColId(c.id))
      const a = { ...args, droppableContainers: pool }
      const hits = pointerWithin(a)
      const found = hits.length > 0 ? hits : rectIntersection(a)
      let overId = getFirstCollision(found, 'id')
      if (overId != null) {
        if (isDropId(overId) && l) {
          const ids = l.cards[rawCol(overId)] ?? []
          if (ids.length > 0) {
            overId = closestCenter({ ...a, droppableContainers: pool.filter((c) => ids.includes(String(c.id))) })[0]?.id ?? overId
          }
        }
        lastOver.current = overId
        return [{ id: overId }]
      }
      return lastOver.current ? [{ id: lastOver.current }] : []
    },
    [active],
  )

  // ── arrasto ──
  function onDragStart(e: DragStartEvent) {
    frozen.current = board
    lastOver.current = null
    const type = e.active.data.current?.type === 'column' ? 'column' : 'card'
    setActive({ type, id: String(e.active.id) })
    setLayout(layoutOf(board))
  }

  function onDragOver(e: DragOverEvent) {
    const { active: a, over } = e
    const l = layoutRef.current
    if (!over || !l || a.data.current?.type !== 'card') return
    const from = containerOf(a.id, l)
    const to = containerOf(over.id, l)
    if (!from || !to || from === to) return
    const target = l.cards[to]
    let index = target.length
    if (!isDropId(over.id) && !isColId(over.id)) {
      const overIndex = target.indexOf(String(over.id))
      const t = a.rect.current.translated
      const below = !!t && t.top > over.rect.top + over.rect.height / 2
      index = overIndex + (below ? 1 : 0)
    }
    setLayout({
      ...l,
      cards: {
        ...l.cards,
        [from]: l.cards[from].filter((id) => id !== String(a.id)),
        [to]: [...target.slice(0, index), String(a.id), ...target.slice(index)],
      },
    })
  }

  function finish() {
    frozen.current = null
    lastOver.current = null
    setActive(null)
    setLayout(null)
  }

  function onDragEnd(e: DragEndEvent) {
    const { active: a, over } = e
    const l = layoutRef.current
    const fz = frozen.current
    if (!l || !fz) return finish()

    if (a.data.current?.type === 'column') {
      if (over && isColId(over.id) && a.id !== over.id) {
        const order = arrayMove(l.columns, l.columns.indexOf(rawCol(a.id)), l.columns.indexOf(rawCol(over.id)))
        const i = order.indexOf(rawCol(a.id))
        const pos = (k: number) => (k >= 0 && k < order.length ? (fz.columns.find((c) => c.id === order[k])?.position ?? null) : null)
        updateColumn(rawCol(a.id), { position: between(pos(i - 1), pos(i + 1)) }).catch(() => undefined)
      }
      return finish()
    }

    if (over) {
      let cur = l
      const col = containerOf(a.id, cur)
      const overCol = containerOf(over.id, cur)
      if (col && overCol && col === overCol) {
        const oldI = cur.cards[col].indexOf(String(a.id))
        const newI = isDropId(over.id) ? cur.cards[col].length - 1 : cur.cards[col].indexOf(String(over.id))
        if (oldI !== newI && newI >= 0) cur = { ...cur, cards: { ...cur.cards, [col]: arrayMove(cur.cards[col], oldI, newI) } }
      }
      const to = containerOf(a.id, cur)
      if (to) {
        const ids = cur.cards[to]
        const i = ids.indexOf(String(a.id))
        const from = fz.columns.find((c) => c.cards.some((k) => k.id === String(a.id)))
        const same = from?.id === to && from.cards.findIndex((k) => k.id === String(a.id)) === i
        if (!same) {
          const pos = (k: number) => (k >= 0 && k < ids.length ? (fz.columns.flatMap((c) => c.cards).find((c) => c.id === ids[k])?.position ?? null) : null)
          updateCard(String(a.id), { column_id: to, position: between(pos(i - 1), pos(i + 1)) }).catch(() => undefined)
        }
      }
    }
    finish()
  }

  // ── nomes para o leitor de tela ──
  const nameOf = (id: UniqueIdentifier) => (isColId(id) ? colMap.get(rawCol(id))?.name : cardMap.get(String(id))?.title) ?? 'item'
  const spot = (id: UniqueIdentifier) => {
    const l = layoutRef.current
    if (!l) return ''
    const c = containerOf(id, l)
    if (!c) return ''
    const ids = l.cards[c]
    return `na coluna ${colMap.get(c)?.name ?? ''}, posição ${Math.max(1, ids.indexOf(String(id)) + 1)} de ${ids.length}`
  }
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => (isColId(a.id) ? `Coluna ${nameOf(a.id)} pega.` : `Cartão ${nameOf(a.id)} pego, ${spot(a.id)}.`),
    onDragOver: ({ active: a, over }) => {
      if (!over) return undefined
      if (isColId(a.id)) return `Coluna ${nameOf(a.id)} sobre ${nameOf(over.id)}.`
      return `Cartão ${nameOf(a.id)} ${spot(a.id)}.`
    },
    onDragEnd: ({ active: a, over }) => {
      if (!over) return `${isColId(a.id) ? 'Coluna' : 'Cartão'} ${nameOf(a.id)} solto no lugar de origem.`
      if (isColId(a.id)) return `Coluna ${nameOf(a.id)} solta.`
      return `Cartão ${nameOf(a.id)} solto ${spot(a.id)}.`
    },
    onDragCancel: ({ active: a }) => `Movimento cancelado. ${isColId(a.id) ? 'Coluna' : 'Cartão'} ${nameOf(a.id)} voltou ao lugar.`,
  }

  // ── ações sem arrastar ──
  const moveCardTo = (cardId: string, columnId: string) => {
    const target = board.columns.find((c) => c.id === columnId)
    const pos = (target?.cards.reduce((m, c) => Math.max(m, c.position), 0) ?? 0) + 1
    updateCard(cardId, { column_id: columnId, position: pos }).then(
      () => toast.success(`Movido para ${target?.name ?? 'a coluna'}`),
      () => undefined,
    )
  }
  const moveColumn = (id: string, dir: -1 | 1) => {
    const cols = board.columns
    const i = cols.findIndex((c) => c.id === id)
    const j = i + dir
    if (j < 0 || j >= cols.length) return
    // vai para depois (dir 1) ou antes (dir -1) do vizinho
    const prev = dir === 1 ? cols[j].position : (cols[j - 1]?.position ?? null)
    const next = dir === 1 ? (cols[j + 1]?.position ?? null) : cols[j].position
    updateColumn(id, { position: between(prev, next) }).catch(() => undefined)
  }
  const addCard = (columnId: string, title: string) => {
    createCard({ column_id: columnId, title }).catch(() => undefined)
  }

  function askDeleteColumn(c: BoardColumn) {
    if (board.columns.length <= 1) {
      toast.error('Um quadro precisa de pelo menos uma coluna. Crie outra antes de apagar esta.')
      return
    }
    setDelCol(c)
  }

  const openCard = openId ? (board.columns.flatMap((c) => c.cards).find((c) => c.id === openId) ?? null) : null
  const activeCard = active?.type === 'card' ? cardMap.get(active.id) : null
  const activeCol = active?.type === 'column' ? colMap.get(rawCol(active.id)) : null

  // ── indicador de coluna (celular) ──
  const scroller = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(0)
  const onScroll = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const cols = Array.from(el.querySelectorAll<HTMLElement>('[data-col]'))
    let best = 0
    let dist = Infinity
    cols.forEach((c, i) => {
      const d = Math.abs(c.offsetLeft - 16 - el.scrollLeft)
      if (d < dist) {
        dist = d
        best = i
      }
    })
    setVisible(best)
  }, [])
  useEffect(onScroll, [onScroll, board.columns.length])
  const goToColumn = (i: number) => {
    const el = scroller.current
    const c = el?.querySelectorAll<HTMLElement>('[data-col]')[i]
    if (el && c) el.scrollTo({ left: c.offsetLeft - 16, behavior: 'smooth' })
  }

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={finish}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: 'Para pegar, aperte espaço. Mova com as setas. Aperte espaço de novo para soltar ou Esc para cancelar.',
          },
        }}
      >
        <div
          ref={scroller}
          onScroll={onScroll}
          data-board-scroller
          className={cn(
            'relative -mx-4 flex items-start gap-3 overflow-x-auto px-4 pb-2 scroll-px-4 lg:mx-0 lg:gap-4 lg:snap-none lg:px-0',
            active ? 'snap-none' : 'snap-x snap-mandatory',
          )}
        >
          <SortableContext items={layout.columns.map(colDndId)} strategy={horizontalListSortingStrategy}>
            {layout.columns.map((id, index) => {
              const col = colMap.get(id)
              if (!col) return null
              const cards = layout.cards[id].map((k) => cardMap.get(k)).filter((k): k is BoardCard => !!k)
              return (
                <Column
                  key={id}
                  column={col}
                  cards={cards}
                  index={index}
                  total={layout.columns.length}
                  allColumns={shown.columns}
                  goals={goals}
                  today={today}
                  isLast={id === lastColId}
                  flashIds={flash}
                  onOpenCard={setOpenId}
                  onMoveCard={moveCardTo}
                  onDeleteCard={setDelCard}
                  onAddCard={addCard}
                  onRename={(cid, name) => updateColumn(cid, { name }).catch(() => undefined)}
                  onMoveColumn={moveColumn}
                  onDeleteColumn={askDeleteColumn}
                />
              )
            })}
          </SortableContext>

          {addingCol ? (
            <AddColumnForm
              onClose={() => setAddingCol(false)}
              onAdd={(name) => {
                createColumn(board.id, name).catch(() => undefined)
                setAddingCol(false)
              }}
            />
          ) : (
            <Button
              variant="secondary"
              onClick={() => setAddingCol(true)}
              aria-label="Adicionar coluna"
              title="Adicionar coluna"
              className="w-[86vw] max-w-[360px] shrink-0 snap-start lg:w-12 lg:px-0"
            >
              <Plus size={20} weight="bold" aria-hidden />
              <span className="lg:sr-only">Adicionar coluna</span>
            </Button>
          )}
        </div>

        <DragOverlay dropAnimation={{ duration: 160 }}>
          {activeCard ? (
            <CardView card={activeCard} goal={activeCard.goal_id ? goals.get(activeCard.goal_id) : null} floating style={{ width: 'min(340px, 80vw)' }} />
          ) : activeCol ? (
            <ColumnPreview column={activeCol} cards={layout.cards[activeCol.id].map((k) => cardMap.get(k)).filter((k): k is BoardCard => !!k)} goals={goals} />
          ) : null}
        </DragOverlay>
      </DndContext>

      {board.columns.length > 1 && (
        <div className="mt-1 flex justify-center lg:hidden" role="group" aria-label="Colunas do quadro">
          {board.columns.map((c, i) => (
            <button key={c.id} type="button" aria-label={`Ir para a coluna ${c.name}`} aria-current={i === visible} onClick={() => goToColumn(i)} className="flex h-11 w-11 items-center justify-center">
              <span className={cn('h-2 rounded-pill transition-all', i === visible ? 'w-5 bg-p-brand' : 'w-2 bg-p-field')} />
            </button>
          ))}
        </div>
      )}

      <CardSheet card={openCard} columns={board.columns} goals={data?.goals ?? []} onClose={() => setOpenId(null)} />

      <ConfirmDialog
        open={!!delCard}
        title="Apagar este cartão?"
        message={delCard ? `O cartão "${delCard.title}" some do quadro. Isso não pode ser desfeito.` : undefined}
        confirmLabel="Apagar cartão"
        onClose={() => setDelCard(null)}
        onConfirm={() => {
          const c = delCard
          setDelCard(null)
          if (c) deleteCard(c.id).then(() => toast.success('Cartão apagado'), () => undefined)
        }}
      />
      <ConfirmDialog
        open={!!delCol}
        title={delCol ? `Apagar a coluna ${delCol.name}?` : 'Apagar coluna?'}
        message={
          delCol
            ? delCol.cards.length > 0
              ? `${delCol.cards.length} ${plural(delCol.cards.length, 'cartão some', 'cartões somem')} junto com a coluna. Isso não pode ser desfeito.`
              : 'A coluna não tem cartões. Isso não pode ser desfeito.'
            : undefined
        }
        confirmLabel="Apagar coluna"
        onClose={() => setDelCol(null)}
        onConfirm={() => {
          const c = delCol
          setDelCol(null)
          if (c) deleteColumn(c.id).then(() => toast.success('Coluna apagada'), () => undefined)
        }}
      />
    </>
  )
}

function AddColumnForm({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [v, setV] = useState('')
  return (
    <form
      className="flex w-[86vw] max-w-[360px] shrink-0 snap-start flex-col gap-2 rounded-card bg-p-surface-2 p-3 lg:w-[260px]"
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) onAdd(v.trim())
      }}
    >
      <input
        autoFocus
        aria-label="Nome da nova coluna"
        placeholder="Nome da coluna"
        value={v}
        maxLength={60}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        className="h-11 w-full rounded-ctl border border-p-field bg-p-surface px-3 text-p-ink placeholder:text-p-ink-2"
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={!v.trim()}>
          Adicionar coluna
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}
