'use client'

import { useTheme } from 'next-themes'
import { useSyncExternalStore } from 'react'
import { Segmented } from '@/components/ui/segmented'
import { Card } from '@/components/ui/section'

const noop = () => () => {}

export function AppearanceCard() {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = useSyncExternalStore(noop, () => true, () => false)
  const value = mounted && resolvedTheme === 'dark' ? 'dark' : 'light'
  return (
    <Card title="Aparência">
      <Segmented
        aria-label="Tema"
        value={value}
        onChange={setTheme}
        options={[
          { value: 'light', label: 'Claro' },
          { value: 'dark', label: 'Escuro' },
        ]}
      />
    </Card>
  )
}
