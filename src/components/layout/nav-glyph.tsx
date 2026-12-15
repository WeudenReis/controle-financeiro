'use client'

import {
  Bank,
  ChartLineUp,
  ArrowsClockwise,
  ClockCounterClockwise,
  GearSix,
  House,
  ListChecks,
  Kanban,
  Receipt,
  Tag,
  Target,
  type Icon as PhosphorIcon,
  type IconWeight,
} from '@phosphor-icons/react'
import type { NavIconName } from './nav'

const MAP: Record<NavIconName, PhosphorIcon> = {
  House,
  ChartLineUp,
  Receipt,
  ArrowsClockwise,
  Target,
  ListChecks,
  Kanban,
  Bank,
  Tag,
  ClockCounterClockwise,
  GearSix,
}

export function NavGlyph({ name, size = 20, weight = 'regular' }: { name: NavIconName; size?: number; weight?: IconWeight }) {
  const Cmp = MAP[name]
  return <Cmp size={size} weight={weight} aria-hidden />
}
