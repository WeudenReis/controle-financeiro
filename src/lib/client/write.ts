// Escrita otimista sobre uma chave do SWR. A tela mostra a cópia do servidor com todas as gravações
// que ela ainda não tem, na ordem em que foram feitas: duas seguidas não se apagam, e a resposta do
// servidor troca o provisório sem sumir por um instante.
import { mutate } from 'swr'

export interface Write<S, R> {
  optimistic?: (s: S) => S
  request: () => Promise<R>
  // troca o dado provisório pelo que o servidor devolveu; recebe o estado já com o provisório
  commit?: (s: S, r: R) => S
}

// uma gravação presa (o iPhone suspende o app no meio) não pode segurar as outras para sempre
const PATIENCE = 8000

interface Op<S> {
  apply: (s: S) => S
  sending: Promise<void> | null
}

export function createWriter<S>(key: string, notReady: string) {
  let ops: Op<S>[] = []
  // a cópia sem nenhuma das gravações de `ops`; o SWR recusa leituras enquanto há gravação a caminho
  let base: S | undefined
  let last = 0
  const replay = () => ops.reduce((s, op) => op.apply(s), base as S)

  return function write<R>({ optimistic = (s) => s, request, commit }: Write<S, R>): Promise<R> {
    const turn = ++last
    const op: Op<S> = { apply: optimistic, sending: null }
    const drop = () => {
      ops = ops.filter((o) => o !== op)
    }
    return new Promise<R>((resolve, reject) => {
      let result: R
      mutate<S>(
        key,
        async (current) => {
          if (current === undefined) throw new Error(notReady)
          op.sending = request().then(
            (r) => {
              result = r
              if (commit) op.apply = (s) => commit(optimistic(s), r)
              op.sending = null
            },
            (e) => {
              drop()
              reject(e)
            },
          )
          await op.sending
          // só a última grava na tela, e espera as outras: a leitura que vem depois ainda não as teria
          const limit = Date.now() + PATIENCE
          while (turn === last && ops.some((o) => o.sending) && Date.now() < limit) {
            await Promise.race([Promise.all(ops.map((o) => o.sending)), new Promise((r) => setTimeout(r, limit - Date.now()))])
          }
          return current
        },
        {
          optimisticData: (_, shown) => {
            if (shown === undefined) return undefined as S
            base ??= shown
            ops.push(op)
            return replay()
          },
          populateCache: () => {
            const next = replay()
            ops = []
            base = undefined
            return next
          },
          rollbackOnError: true,
          revalidate: true,
        },
      ).then(
        () => resolve(result),
        (e) => {
          drop()
          reject(e)
        },
      )
    })
  }
}
