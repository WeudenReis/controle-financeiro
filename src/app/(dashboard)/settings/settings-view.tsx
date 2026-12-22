'use client'

import { AboutCard } from '@/components/settings/about-card'
import { AppearanceCard } from '@/components/settings/appearance-card'
import { ExportCard } from '@/components/settings/export-card'
import { InstallCard } from '@/components/settings/install-card'
import { NotificationCard } from '@/components/settings/notification-card'
import { ProfileCard } from '@/components/settings/profile-card'
import { SecurityCard } from '@/components/settings/security-card'
import { ShortcutCard } from '@/components/settings/shortcut-card'
import { WidgetCard } from '@/components/settings/widget-card'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useSnapshot } from '@/lib/client/use-snapshot'

export function SettingsView() {
  const { data, error, isLoading } = useSnapshot()

  if (error && !data) {
    return (
      <PageShell title="Ajustes">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar os ajustes" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }
  if (isLoading || !data) {
    return (
      <PageShell title="Ajustes">
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-52" />
          <Skeleton className="h-32" />
        </div>
      </PageShell>
    )
  }
  return (
    <PageShell title="Ajustes">
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="flex flex-col gap-4 lg:gap-6">
          <ProfileCard settings={data.settings} />
          <AppearanceCard />
          <NotificationCard />
          <ShortcutCard wallets={data.wallets} rev={data.rev} />
          <WidgetCard rev={data.rev} />
          <InstallCard />
        </div>
        <div className="flex flex-col gap-4 lg:gap-6">
          <ExportCard snap={data} />
          <SecurityCard rev={data.rev} />
          <AboutCard lastSync={data.last_sync_at} count={data.transactions.length} />
        </div>
      </div>
    </PageShell>
  )
}
