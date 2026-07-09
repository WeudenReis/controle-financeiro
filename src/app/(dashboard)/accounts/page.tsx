import PageShell from '@/components/layout/page-shell'
import AccountsClient from './accounts-client'

export default function AccountsPage() {
  return (
    <PageShell title="Contas" subtitle="Seu patrimônio conectado via Open Finance">
      <AccountsClient />
    </PageShell>
  )
}
