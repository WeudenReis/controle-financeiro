import { Suspense } from 'react'
import { BoardView } from './board-view'

export default function BoardPage() {
  // useSearchParams (?b=<id>) pede um limite de Suspense
  return (
    <Suspense fallback={null}>
      <BoardView />
    </Suspense>
  )
}
