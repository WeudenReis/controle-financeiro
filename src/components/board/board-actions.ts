// Ações de quadro (criar, renomear, apagar). O snapshot não traz essas ações prontas: chama a API e recarrega.
import { mutate } from 'swr'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { SNAPSHOT_KEY, errorMessage } from '@/lib/client/use-snapshot'

const DEFAULT_COLUMNS = ['A fazer', 'Em andamento', 'Feito']

async function guard<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f()
  } catch (e) {
    toast.error(errorMessage(e))
    return null
  } finally {
    await mutate(SNAPSHOT_KEY)
  }
}

// Quadro novo já nasce com três colunas (o servidor cria vazio)
export async function createBoard(name: string): Promise<string | null> {
  const board = await guard(async () => {
    const b = await api.boards.create(name)
    for (const c of DEFAULT_COLUMNS) await api.boards.createColumn(b.id, c)
    return b
  })
  return board?.id ?? null
}

export async function renameBoard(id: string, name: string): Promise<boolean> {
  return (await guard(() => api.boards.update(id, { name }))) !== null
}

export async function deleteBoard(id: string): Promise<boolean> {
  return (await guard(() => api.boards.remove(id))) !== null
}
