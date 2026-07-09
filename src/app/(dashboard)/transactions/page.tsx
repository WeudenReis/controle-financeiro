import TransactionsTableClient from './transactions-table'
import PageShell from '@/components/layout/page-shell'
import { ArrowLeftRight } from 'lucide-react'

export default function TransactionsPage() {
  return (
    <PageShell title="Transações" icon={<ArrowLeftRight size={20} className="text-primary" />}>
      <div className="pb-24 md:pb-6">
        <TransactionsTableClient initialData={[]} />
      </div>
    </PageShell>
  )
}
