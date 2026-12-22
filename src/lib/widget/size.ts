// Tamanho de cada widget, em pontos, pela tela do iPhone (tabela da Apple). O aparelho manda a tela
// e o servidor escolhe: tela nova se resolve aqui, sem trocar nada no iPhone.
export const FAMILIES = ['small', 'medium', 'large'] as const
export type WidgetFamily = (typeof FAMILIES)[number]

interface Sizes {
  small: number
  wide: number
  tall: number
}

const BY_SCREEN: Record<string, Sizes> = {
  '440x956': { small: 170, wide: 364, tall: 382 },
  '430x932': { small: 170, wide: 364, tall: 382 },
  '428x926': { small: 170, wide: 364, tall: 382 },
  '414x896': { small: 169, wide: 360, tall: 379 },
  '402x874': { small: 162, wide: 346, tall: 362 },
  '393x852': { small: 158, wide: 338, tall: 354 },
  '390x844': { small: 158, wide: 338, tall: 354 },
  '375x812': { small: 155, wide: 329, tall: 345 },
  '360x780': { small: 155, wide: 329, tall: 345 },
}

export function widgetSize(family: WidgetFamily, screen: string | null): { width: number; height: number } {
  const [a, b] = (screen ?? '').split('x').map((n) => Math.round(Number(n)))
  // a tela vem deitada quando o iPhone está de lado
  const s = BY_SCREEN[`${Math.min(a, b)}x${Math.max(a, b)}`] ?? BY_SCREEN['430x932']
  return { width: family === 'small' ? s.small : s.wide, height: family === 'large' ? s.tall : s.small }
}
