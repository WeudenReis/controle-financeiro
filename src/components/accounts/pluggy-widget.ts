// Widget Pluggy Connect (script de terceiro). Só é carregado quando o dono clica em conectar ou reconectar,
// nunca na abertura da tela.
const SRC = 'https://cdn.pluggy.ai/pluggy-connect/latest/pluggy-connect.js'

interface PluggyItemData {
  item: { id: string; connector?: { name?: string } | null }
}

interface PluggyConnectInstance {
  init: () => void | Promise<void>
}

interface PluggyConnectOptions {
  connectToken: string
  updateItem?: string
  includeSandbox?: boolean
  onSuccess: (data: PluggyItemData) => void
  onError: (error: { message?: string }) => void
  onClose: () => void
}

declare global {
  interface Window {
    PluggyConnect?: new (options: PluggyConnectOptions) => PluggyConnectInstance
  }
}

let loading: Promise<void> | null = null

export function loadPluggyScript(): Promise<void> {
  if (window.PluggyConnect) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      loading = null
      reject(new Error('Não foi possível carregar o widget da Pluggy. Confira a internet e tente de novo.'))
    }
    document.body.appendChild(script)
  })
  return loading
}

export interface WidgetCallbacks {
  onSuccess: (itemId: string, connectorName: string) => void
  onError: (message: string) => void
  onClose: () => void
}

// Abre o widget. `updateItem` reabre aquele banco para renovar a autorização.
export async function openPluggyWidget(connectToken: string, cb: WidgetCallbacks, updateItem?: string): Promise<void> {
  await loadPluggyScript()
  const Ctor = window.PluggyConnect
  if (!Ctor) throw new Error('O widget da Pluggy não ficou disponível. Tente de novo.')
  const widget = new Ctor({
    connectToken,
    updateItem,
    // o Meu Pluggy (uso pessoal gratuito) só aparece com esta opção ligada
    includeSandbox: true,
    onSuccess: ({ item }) => cb.onSuccess(item.id, item.connector?.name ?? 'Banco'),
    onError: (e) => cb.onError(e?.message ?? 'A conexão não foi concluída.'),
    onClose: cb.onClose,
  })
  await widget.init()
}
