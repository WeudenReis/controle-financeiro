import { todayBR } from '@/lib/domain/dates'
import { widgetData } from '@/lib/widget/data'
import { FAMILIES } from '@/lib/widget/size'
import type { Db } from '../db/client'
import { buildSnapshot } from '../repo/snapshot'
import { widgetImage } from './image'

// ?familia=small|medium|large&tela=430x932
export async function respondWithWidget(req: Request, db: Db): Promise<Response> {
  const q = new URL(req.url).searchParams
  const family = FAMILIES.find((f) => f === q.get('familia')) ?? 'medium'
  return widgetImage(widgetData(await buildSnapshot(db), todayBR()), family, q.get('tela'))
}
