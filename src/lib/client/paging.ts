// Números de página a mostrar: primeira, última e as vizinhas da atual. null = reticências.
export function pageWindow(page: number, pages: number): Array<number | null> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const start = Math.max(2, Math.min(page - 1, pages - 4))
  const end = Math.min(pages - 1, Math.max(page + 1, 5))
  const out: Array<number | null> = [1]
  // um vão de uma página só mostra a própria página
  if (start > 2) out.push(start === 3 ? 2 : null)
  for (let p = start; p <= end; p++) out.push(p)
  if (end < pages - 1) out.push(end === pages - 2 ? pages - 1 : null)
  out.push(pages)
  return out
}
