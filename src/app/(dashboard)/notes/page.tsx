import { Suspense } from 'react'
import { NotesView } from './notes-view'

export default function NotesPage() {
  return (
    <Suspense>
      <NotesView />
    </Suspense>
  )
}
