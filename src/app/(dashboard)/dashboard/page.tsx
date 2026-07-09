import { Suspense } from 'react'
import PoupiHome from './poupi-home'

export default function DashboardPage() {
  return (
    <Suspense>
      <PoupiHome />
    </Suspense>
  )
}
