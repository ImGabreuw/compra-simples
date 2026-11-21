import type { DatasetVersion } from "../../application/data-backup.ts"
import type { ShoppingEvent, StoredShoppingEvent } from "../../application/shopping-events.ts"
import type { SavedShoppingList, ShoppingListRepository } from "../../application/shopping-list-repository.ts"
import { TransferError } from "../../application/transfer-json.ts"
import { queueShoppingEvent, trimAnalyticsOutbox } from "./analytics-outbox.ts"
import { createdIndex, historyStore, listStore, metadataStore, openShoppingDatabase, outboxStore } from "./database.ts"
import { bumpDatasetVersion, getDatasetVersion, initialDatasetVersion, readDatasetVersion } from "./dataset-version.ts"

const continueCursor = Symbol("continue cursor")
type StoredList = SavedShoppingList & { id: string; revision?: number }

export function createIndexedDbShoppingListRepository(notifyAnalytics?: () => void, generation?: number): ShoppingListRepository {
  let startupGeneration: Promise<number> | undefined

  function currentGeneration() {
    if (generation !== undefined) return Promise.resolve(generation)
    startupGeneration ??= getDatasetVersion().then(version => version.generation).catch(error => {
      startupGeneration = undefined
      throw error
    })
    return startupGeneration
  }

  async function transact<Read, Result>(
    stores: string[],
    mode: IDBTransactionMode,
    read: (transaction: IDBTransaction) => IDBRequest<Read>,
    apply: (value: Read, transaction: IDBTransaction, version: DatasetVersion) => Result | typeof continueCursor,
  ): Promise<Result> {
    const db = await openShoppingDatabase()
    const wantedGeneration = mode === "readwrite" ? await currentGeneration() : undefined
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, mode)
      let result: Result
      let failure: unknown

      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("IndexedDB transaction aborted"))

      function guard(work: () => void) {
        try {
          work()
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
      function start(version: DatasetVersion) {
        if (wantedGeneration !== undefined && wantedGeneration !== version.generation) {
          throw new TransferError("Os dados foram substituídos. Abra a lista novamente.")
        }
        const request = read(transaction)
        request.onsuccess = () => guard(() => {
          const value = apply(request.result, transaction, version)
          if (value !== continueCursor) result = value
        })
      }
      if (mode === "readwrite") {
        const version = readDatasetVersion(transaction)
        version.onsuccess = () => guard(() => start(version.result ?? initialDatasetVersion))
      } else {
        guard(() => start(initialDatasetVersion))
      }
    })
  }

  const mutationStores = [listStore, historyStore, metadataStore, ...(notifyAnalytics ? [outboxStore] : [])]
  const observationStores = mutationStores.filter(store => store !== listStore)

  function saveEvents(transaction: IDBTransaction, events: ShoppingEvent[], revision: number) {
    if (!events.length) return
    const history = transaction.objectStore(historyStore)
    const outbox = notifyAnalytics && transaction.objectStore(outboxStore)
    for (const event of events) {
      const stored = { ...event, revision }
      history.add(stored)
      if (outbox) queueShoppingEvent(outbox, stored)
    }
    if (outbox) trimAnalyticsOutbox(outbox, Date.now())
  }

  function afterCommit<Result>(result: Result): Result {
    notifyAnalytics?.()
    return result
  }

  function recordFor(value: unknown): StoredList {
    const record = value as StoredList | undefined
    if (!record?.list) throw new Error("Shopping list not found")
    return record
  }

  function get(listId: string) {
    return transact([listStore], "readonly", tx => tx.objectStore(listStore).get(listId), value => recordFor(value).list)
  }

  return {
    getAll() {
      return transact([listStore], "readonly", tx => tx.objectStore(listStore).index(createdIndex).getAll(), (records: StoredList[]) => (
        records.reverse().map(({ createdAt, list }) => ({ createdAt, list }))
      ))
    },
    get,
    create(list, event, mode) {
      let newestCreatedAt = 0
      return transact(mutationStores, "readwrite", tx => tx.objectStore(listStore).index(createdIndex).openCursor(null, "prev"), (cursor, tx, version) => {
        if (cursor) {
          const record = cursor.value as StoredList
          newestCreatedAt = Math.max(newestCreatedAt, record.createdAt)
          if (mode === "reuse-draft") {
            if (!record.list.archived && record.list.status !== "completed") return record.list
            cursor.continue()
            return continueCursor
          }
        }
        const createdAt = Math.max(Date.now(), newestCreatedAt + 1)
        if (!Number.isFinite(new Date(createdAt).getTime())) throw new TransferError("Não foi possível gerar a data da lista.")
        const revision = 1
        tx.objectStore(listStore).add({ id: list.id, createdAt, list, revision } satisfies StoredList)
        saveEvents(tx, [event], revision)
        bumpDatasetVersion(tx, version)
        return list
      }).then(afterCommit).catch(error => {
        if (mode === "import" && error instanceof DOMException && error.name === "ConstraintError") return get(list.id)
        throw error
      })
    },
    update(listId, mutate) {
      return transact(mutationStores, "readwrite", tx => tx.objectStore(listStore).get(listId), (value, tx, version) => {
        const record = recordFor(value)
        const { list, events } = mutate(record.list)
        if (list === record.list && !events.length) return list
        const revision = (record.revision ?? 0) + 1
        if (revision >= Number.MAX_SAFE_INTEGER) throw new TransferError("A revisão da lista atingiu o limite.")
        tx.objectStore(listStore).put({ ...record, list, revision })
        saveEvents(tx, events, revision)
        bumpDatasetVersion(tx, version)
        return list
      }).then(afterCommit)
    },
    recordObservation(event) {
      if (event.name !== "item_check_location_resolved") return Promise.resolve()
      return transact(observationStores, "readwrite", tx => tx.objectStore(historyStore).get(event.checkEventId), (value, tx, version) => {
        const check = value as StoredShoppingEvent | undefined
        if (check?.name === "shopping_item_marked" && check.listId === event.listId && check.after.id === event.itemId) {
          saveEvents(tx, [event], check.revision)
          bumpDatasetVersion(tx, version)
        }
      }).then(afterCommit)
    },
  }
}
