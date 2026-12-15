import { PageShell } from '@/components/layout/page-shell'
import { EmptyState } from '@/components/ui/empty-state'

export default function Page() {
  return (
    <PageShell title="Recorrentes">
      <div className="p-card">
        <EmptyState icon="ArrowsClockwise" title="Em construção" text="Esta tela está sendo feita e chega em breve." />
      </div>
    </PageShell>
  )
}
