import { Suspense } from 'react'
import { TransactionsView } from './transactions-view'

export default function TransactionsPage() {
  return (
    <Suspense>
      <TransactionsView />
    </Suspense>
  )
}
