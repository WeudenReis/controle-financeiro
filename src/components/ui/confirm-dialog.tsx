'use client'

import { useState } from 'react'
import { Button } from './button'
import { Sheet } from './sheet'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message?: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
  onClose: () => void
  stacked?: boolean
}

export function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel = 'Cancelar', danger = true, onConfirm, onClose, stacked = true }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      stacked={stacked}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy} data-autofocus>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={go} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {message && <p className="text-base text-p-ink-2">{message}</p>}
    </Sheet>
  )
}
