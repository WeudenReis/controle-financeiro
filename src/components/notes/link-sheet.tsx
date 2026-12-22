'use client'

import { useState } from 'react'
import type { Editor } from '@tiptap/react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { safeUrl } from './formats'

export function LinkSheet({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [start] = useState(() => {
    if (editor.isActive('link')) editor.commands.extendMarkRange('link')
    const { from, to } = editor.state.selection
    return { url: (editor.getAttributes('link').href as string | undefined) ?? '', name: editor.state.doc.textBetween(from, to, ' '), from, to }
  })
  const [url, setUrl] = useState(start.url)
  const [name, setName] = useState(start.name)
  const [err, setErr] = useState<string | null>(null)
  const back = () => {
    onClose()
    requestAnimationFrame(() => !editor.isDestroyed && editor.commands.focus())
  }
  return (
    <Sheet open onClose={back} title={start.url ? 'Editar Link' : 'Adicionar Link'} size="sm">
      <form
        noValidate
        className="flex flex-col gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault()
          const href = safeUrl(url)
          if (!href) return setErr('Escreva um endereço, como mercado.com.br.')
          const at = { from: start.from, to: start.to }
          // sem trocar o nome, o que já estava em negrito ou destacado continua assim
          if (name.trim() && name === start.name) editor.chain().setTextSelection(at).setLink({ href }).setTextSelection(at.to).run()
          else editor.chain().insertContentAt(at, { type: 'text', text: name.trim() || url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run()
          back()
        }}
      >
        <Field label="Link para" error={err}>
          {(p) => <Input {...p} data-autofocus type="url" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} value={url} onChange={(e) => { setUrl(e.target.value); setErr(null) }} />}
        </Field>
        <Field label="Nome">{(p) => <Input {...p} autoComplete="off" value={name} maxLength={300} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="flex gap-2">
          {start.url && (
            <Button type="button" variant="secondary" size="lg" block onClick={() => { editor.chain().setTextSelection({ from: start.from, to: start.to }).unsetLink().run(); back() }}>
              Remover Link
            </Button>
          )}
          <Button type="submit" size="lg" block>
            OK
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
