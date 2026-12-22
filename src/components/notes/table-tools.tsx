'use client'

// Alças da tabela, como no Notas do Mac: uma acima da coluna e outra à esquerda da linha em que está o cursor.
import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { CaretDown, DotsThree, DotsThreeVertical } from '@phosphor-icons/react'
import { MenuPanel, type MenuAnchor, type MenuEntry } from '@/components/board/menu'
import { cn } from '@/lib/utils'
import { tableToText } from './formats'

const item = (key: string, label: string, onSelect: () => void, danger = false): MenuEntry => ({ kind: 'item', key, label, onSelect, danger })

export const columnMenu = (e: Editor): MenuEntry[] => [
  item('ca', 'Adicionar Coluna Antes', () => e.chain().focus().addColumnBefore().run()),
  item('cd', 'Adicionar Coluna Depois', () => e.chain().focus().addColumnAfter().run()),
  { kind: 'line', key: 'lc' },
  item('cx', 'Apagar Coluna', () => e.chain().focus().deleteColumn().run(), true),
]
export const rowMenu = (e: Editor): MenuEntry[] => [
  item('la', 'Adicionar Linha Acima', () => e.chain().focus().addRowBefore().run()),
  item('ld', 'Adicionar Linha Abaixo', () => e.chain().focus().addRowAfter().run()),
  { kind: 'line', key: 'll' },
  item('lx', 'Apagar Linha', () => e.chain().focus().deleteRow().run(), true),
]
export const tableMenu = (e: Editor): MenuEntry[] => [
  ...rowMenu(e),
  { kind: 'line', key: 'm1' },
  ...columnMenu(e),
  { kind: 'line', key: 'm2' },
  item('texto', 'Converter em Texto', () => tableToText(e)),
  item('fim', 'Apagar Tabela', () => e.chain().focus().deleteTable().run(), true),
]

interface Box {
  left: number
  top: number
  width: number
  height: number
}
interface Place {
  table: Box
  cell: Box
}

// `frame`: o bloco com position: relative que envolve o texto
export function TableHandles({ editor, frame }: { editor: Editor; frame: React.RefObject<HTMLDivElement | null> }) {
  const [place, setPlace] = useState<Place | null>(null)
  const [open, setOpen] = useState<{ on: 'coluna' | 'linha'; anchor: MenuAnchor } | null>(null)

  useEffect(() => {
    let raf = 0
    const read = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (editor.isDestroyed || !frame.current) return
        const at = editor.view.domAtPos(editor.state.selection.head).node
        const cell = (at instanceof Element ? at : at.parentElement)?.closest<HTMLElement>('td, th')
        const table = cell?.closest('table')
        if (!cell || !table || !editor.isEditable) return setPlace(null)
        const base = frame.current.getBoundingClientRect()
        const box = (el: Element): Box => {
          const r = el.getBoundingClientRect()
          return { left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height }
        }
        const next = { table: box(table), cell: box(cell) }
        setPlace((p) => (JSON.stringify(p) === JSON.stringify(next) ? p : next))
      })
    }
    read()
    editor.on('transaction', read)
    window.addEventListener('resize', read)
    return () => {
      cancelAnimationFrame(raf)
      editor.off('transaction', read)
      window.removeEventListener('resize', read)
    }
  }, [editor, frame])

  if (!place) return null
  const { table, cell } = place
  const handle = (on: 'coluna' | 'linha') => ({
    type: 'button' as const,
    tabIndex: -1,
    'aria-label': on === 'coluna' ? 'Opções da coluna' : 'Opções da linha',
    'aria-expanded': open?.on === on,
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      const r = e.currentTarget.getBoundingClientRect()
      setOpen(open?.on === on ? null : { on, anchor: on === 'coluna' ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : { left: r.left, right: r.left + 224, top: r.top, bottom: r.bottom } })
    },
  })
  return (
    <div className="pointer-events-none absolute inset-0 hidden lg:block [&>button]:pointer-events-auto">
      {open && <div className="absolute rounded-[2px] border-2 border-n-accent" style={open.on === 'coluna' ? { left: cell.left, top: table.top, width: cell.width, height: table.height } : { left: table.left, top: cell.top, width: table.width, height: cell.height }} />}
      <button {...handle('coluna')} className={cn('absolute flex h-4 items-center justify-center rounded-t-[4px]', open?.on === 'coluna' ? 'bg-n-accent text-n-accent-ink' : 'text-p-ink-2 hover:bg-p-surface-2')} style={{ left: cell.left, top: table.top - 16, width: cell.width }}>
        <DotsThree size={18} weight="bold" aria-hidden />
        {open?.on === 'coluna' && <CaretDown size={11} weight="bold" aria-hidden className="absolute right-1.5" />}
      </button>
      <button {...handle('linha')} className={cn('absolute flex w-4 items-center justify-center rounded-l-[4px]', open?.on === 'linha' ? 'bg-n-accent text-n-accent-ink' : 'text-p-ink-2 hover:bg-p-surface-2')} style={{ left: table.left - 16, top: cell.top, height: cell.height }}>
        <DotsThreeVertical size={16} weight="bold" aria-hidden />
      </button>
      {open && <MenuPanel mac label={open.on === 'coluna' ? 'Opções da coluna' : 'Opções da linha'} items={open.on === 'coluna' ? columnMenu(editor) : rowMenu(editor)} anchor={open.anchor} onClose={() => setOpen(null)} />}
    </div>
  )
}
