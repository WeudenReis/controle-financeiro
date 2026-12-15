import { Suspense } from 'react'
import { GoalsView } from './goals-view'

export default function GoalsPage() {
  // useSearchParams (?m=<id> vindo do Início) pede um limite de Suspense
  return (
    <Suspense fallback={null}>
      <GoalsView />
    </Suspense>
  )
}
