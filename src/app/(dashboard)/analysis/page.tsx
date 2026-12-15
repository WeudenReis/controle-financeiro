import { Suspense } from 'react'
import { AnalysisView } from './analysis-view'

export default function AnalysisPage() {
  // useSearchParams (o mês fica na URL) pede uma fronteira de Suspense
  return (
    <Suspense fallback={null}>
      <AnalysisView />
    </Suspense>
  )
}
