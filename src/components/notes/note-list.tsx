'use client'

// A coluna do meio: notas agrupadas por data, em lista ou em galeria.
import { useState } from 'react'
import { CaretDown, Folder, PushPin } from '@phosphor-icons/react'
import type { NoteSummary } from '@/types/finance'
import { Menu, MenuPanel, anchorAt, type MenuAnchor, type MenuEntry } from '@/components/board/menu'
import { noteDate, plain, rowDate, type NoteGroup, type NoteSort } from '@/lib/domain/notes'
import { cn } from '@/lib/utils'
import { NOTES_DRAG } from './folders'

export const nameOf = (n: Pick<NoteSummary, 'title'>) => n.title || 'Nova Nota'

export type PickMode = 'one' | 'add' | 'range'

interface NoteListProps {
  groups: NoteGroup[]
  today: string
  sort: NoteSort
  gallery: boolean
  wide: boolean
  selected: string[]
  query: string
  // nome da pasta de cada nota; null = não mostrar (já está dentro dela)
  folderOf: (n: NoteSummary) => string | null
  menuOf: (n: NoteSummary) => MenuEntry[]
  onPick: (n: NoteSummary, mode: PickMode) => void
  onDrag: (n: NoteSummary) => void
}

// Marca o termo da busca no título e na prévia.
function Found({ text, query }: { text: string; query: string }) {
  const q = plain(query)
  const at = q ? plain(text).indexOf(q) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <span className="nota-achado">{text.slice(at, at + q.length)}</span>
      {text.slice(at + q.length)}
    </>
  )
}

export function NoteList({ groups, today, sort, gallery, wide, selected, query, folderOf, menuOf, onPick, onDrag }: NoteListProps) {
  const [closed, setClosed] = useState<string[]>([])
  const [menu, setMenu] = useState<{ note: NoteSummary; at: MenuAnchor } | null>(null)

  const press = (n: NoteSummary) => (e: React.MouseEvent) => onPick(n, wide && (e.ctrlKey || e.metaKey) ? 'add' : wide && e.shiftKey ? 'range' : 'one')
  const extra = (n: NoteSummary) => ({
    draggable: wide,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(NOTES_DRAG, n.id)
      e.dataTransfer.effectAllowed = 'move'
      onDrag(n)
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (!wide) return
      e.preventDefault()
      setMenu({ note: n, at: anchorAt(e.clientX, e.clientY) })
    },
  })

  return (
    <>
      {groups.map((g) => {
        const shut = closed.includes(g.label)
        return (
          <section key={g.label} aria-label={g.label} className="max-lg:mb-4 lg:mb-3">
            <h2 className="group sticky top-0 z-[5] border-p-line bg-p-surface max-lg:static max-lg:bg-transparent lg:border-b">
              <button type="button" aria-expanded={!shut} onClick={() => setClosed((c) => (shut ? c.filter((l) => l !== g.label) : [...c, g.label]))} className="flex w-full items-center justify-between px-2.5 py-2 text-left text-base font-bold max-lg:px-1 max-lg:text-xl">
                {g.label}
                <CaretDown size={14} weight="bold" aria-hidden className={cn('text-p-ink-2 transition-transform', shut ? '-rotate-90' : 'lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100')} />
              </button>
            </h2>
            {shut ? null : gallery ? (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-x-3 gap-y-5 pt-2 lg:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] lg:gap-x-6 lg:px-2.5 lg:pt-4">
                {g.notes.map((n) => (
                  <li key={n.id} className="min-w-0 text-center" {...extra(n)}>
                    <button type="button" data-nota={n.id} onClick={press(n)} className="block w-full rounded-[12px]">
                      <span aria-hidden className={cn('block aspect-[4/5] overflow-hidden whitespace-pre-wrap rounded-[12px] border bg-p-surface p-2.5 text-left text-[8px] leading-[1.45] text-p-ink-2 [overflow-wrap:anywhere] lg:p-3 lg:text-[9px]', selected.includes(n.id) ? 'border-n-accent ring-2 ring-n-accent' : 'border-p-line')}>
                        <span className="block text-[11px] font-bold leading-tight text-p-ink lg:text-[12px]">{n.title}</span>
                        {n.excerpt}
                      </span>
                      <span className="mt-2 flex items-center justify-center gap-1 text-sm font-semibold">
                        {n.pinned && !n.deleted_at && <PushPin size={12} weight="fill" aria-label="Fixada" className="shrink-0 text-n-link" />}
                        <span className="truncate">{nameOf(n)}</span>
                      </span>
                      <span className="block truncate text-xs text-p-ink-2">{rowDate(noteDate(n, sort), today)}</span>
                    </button>
                    {!wide && <Menu mac label={`Opções de ${nameOf(n)}`} items={menuOf(n)} />}
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="notas-grupo max-lg:overflow-hidden max-lg:rounded-card max-lg:border max-lg:border-p-line max-lg:bg-p-surface lg:pt-1.5">
                {g.notes.map((n) => {
                  const on = wide && selected.includes(n.id)
                  const folder = folderOf(n)
                  return (
                    <li key={n.id} data-on={on || undefined} className="notas-linha relative flex items-center lg:rounded-[9px]" {...extra(n)}>
                      <button type="button" data-nota={n.id} aria-current={on || undefined} onClick={press(n)} className={cn('min-w-0 flex-1 scroll-my-12 rounded-[9px] py-2.5 pl-4 pr-1 text-left !outline-offset-[-2px] lg:py-2 lg:pl-7 lg:pr-3', on && '!outline-none')}>
                        <span className="block truncate text-base font-bold leading-5 lg:text-[14px]">
                          <Found text={nameOf(n)} query={query} />
                        </span>
                        <span className="block truncate text-sm">
                          {rowDate(noteDate(n, sort), today)}
                          <span className="ml-2 text-p-ink-2">
                            <Found text={n.preview || 'Sem texto adicional'} query={query} />
                          </span>
                        </span>
                        {folder && (
                          <span className="flex items-center gap-1 text-sm text-p-ink-2">
                            <Folder size={14} aria-hidden className="shrink-0" />
                            <span className="truncate">{folder}</span>
                          </span>
                        )}
                      </button>
                      {!wide && <Menu mac label={`Opções de ${nameOf(n)}`} items={menuOf(n)} className="mr-1" />}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
      {menu && <MenuPanel mac label={`Opções de ${nameOf(menu.note)}`} items={menuOf(menu.note)} anchor={menu.at} onClose={() => setMenu(null)} />}
    </>
  )
}
