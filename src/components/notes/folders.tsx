'use client'

// Pastas e etiquetas: a barra lateral no computador e a folha "Pastas" no celular são a mesma lista.
import { useState } from 'react'
import { Bell, Folder, Trash } from '@phosphor-icons/react'
import { Menu, MenuPanel, anchorAt, type MenuAnchor, type MenuEntry } from '@/components/board/menu'
import { cn } from '@/lib/utils'

export const ALL = 'todas'
export const LOOSE = 'notas'
export const TRASH = 'apagadas'
export const REMINDERS = 'lembretes'
// "#casa" é o lugar da etiqueta casa; "#" sozinho são todas as etiquetas
export const ANY_TAG = '#'

export interface PlaceRow {
  id: string
  name: string
  count: number
  // só as pastas que ele criou têm menu
  menu?: MenuEntry[]
}

export const NOTES_DRAG = 'application/x-poupi-notas'

interface FoldersProps {
  places: PlaceRow[]
  tags: string[]
  current: string
  onPick: (id: string) => void
  // notas arrastadas para a pasta (só no computador)
  onDrop: (place: string) => void
}

export function Folders({ places, tags, current, onPick, onDrop }: FoldersProps) {
  const [over, setOver] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ row: PlaceRow; at: MenuAnchor } | null>(null)
  return (
    <>
      <ul className="flex flex-col gap-0.5" aria-label="Pastas">
        {places.map((p) => {
          const on = p.id === current
          const Glyph = p.id === TRASH ? Trash : p.id === REMINDERS ? Bell : Folder
          return (
            <li
              key={p.id}
              className={cn('group flex items-center rounded-[8px]', on ? 'bg-n-pick-off font-semibold' : 'lg:hover:bg-p-surface-2', over === p.id && '!bg-n-accent !text-n-accent-ink')}
              onContextMenu={(e) => {
                if (!p.menu) return
                e.preventDefault()
                setMenu({ row: p, at: anchorAt(e.clientX, e.clientY) })
              }}
              onDragOver={(e) => {
                if (p.id === ALL || p.id === REMINDERS || !e.dataTransfer.types.includes(NOTES_DRAG)) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                setOver(p.id)
              }}
              onDragLeave={() => setOver((o) => (o === p.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault()
                setOver(null)
                onDrop(p.id)
              }}
            >
              <button type="button" aria-current={on || undefined} onClick={() => onPick(p.id)} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-[8px] px-2 text-left text-base lg:min-h-[32px] lg:text-[14px]">
                <Glyph size={20} aria-hidden className={cn('shrink-0', over === p.id ? '' : p.id === TRASH ? 'text-p-ink-2' : 'text-n-accent')} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className={cn('tabular font-normal text-p-ink-2', p.menu && 'lg:group-hover:hidden')}>{p.count}</span>
              </button>
              {p.menu && (
                <Menu mac label={`Opções da pasta ${p.name}`} items={p.menu} className="lg:hidden lg:!h-8 lg:!w-8 lg:group-hover:inline-flex lg:aria-expanded:inline-flex" />
              )}
            </li>
          )
        })}
      </ul>
      {tags.length > 0 && (
        <section aria-label="Etiquetas" className="mt-4">
          <h2 className="px-2 pb-1.5 text-xs font-semibold text-p-ink-2">Etiquetas</h2>
          <div className="flex flex-wrap gap-1.5 px-1">
            {[ANY_TAG, ...tags.map((t) => `#${t}`)].map((t) => (
              <button key={t} type="button" aria-pressed={t === current} onClick={() => onPick(t === current ? ALL : t)} className={cn('max-w-full truncate rounded-[8px] px-2.5 text-base max-lg:h-11 lg:h-7 lg:text-[13px]', t === current ? 'bg-n-accent text-n-accent-ink' : 'bg-n-pick-off')}>
                {t === ANY_TAG ? 'Todas as Etiquetas' : t}
              </button>
            ))}
          </div>
        </section>
      )}
      {menu && <MenuPanel mac label={`Opções da pasta ${menu.row.name}`} items={menu.row.menu!} anchor={menu.at} onClose={() => setMenu(null)} />}
    </>
  )
}
