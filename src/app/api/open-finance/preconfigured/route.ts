import { NextResponse } from 'next/server'

// Bancos já conectados na Pluggy (ex.: via MeuPluggy/dashboard), configurados no
// .env.local como PLUGGY_ITEM_IDS="itemId:Nome,itemId:Nome". O card Open Finance
// consome esta rota para semear a lista local de bancos sem precisar do widget.
export async function GET() {
  const raw = process.env.PLUGGY_ITEM_IDS || ''
  const items = raw
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
    .map(entry => {
      const sep = entry.indexOf(':')
      if (sep === -1) return { itemId: entry, name: 'Banco' }
      return { itemId: entry.slice(0, sep).trim(), name: entry.slice(sep + 1).trim() || 'Banco' }
    })
    .filter(item => item.itemId.length > 0)

  return NextResponse.json({ items })
}
