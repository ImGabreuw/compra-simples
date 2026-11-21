import type { ShoppingEvent, StoredShoppingEvent } from "../../application/shopping-events.ts"
import type { SavedShoppingList, ShoppingListRepository } from "../../application/shopping-list-repository.ts"
import { queueShoppingEvent, trimAnalyticsOutbox } from "./analytics-outbox.ts"
import { createdIndex, historyStore, listStore, openShoppingDatabase, outboxStore } from "./database.ts"

const continueCursor = Symbol("continue cursor")
type StoredList = SavedShoppingList & { id: string; revision?: number }

export function createIndexedDbShoppingListRepository(notifyAnalytics?: () => void): ShoppingListRepository {
  async function transact<Read, Result>(
    stores: string[],
    mode: IDBTransactionMode,
    read: (transaction: IDBTransaction) => IDBRequest<Read>,
    apply: (value: Read, transaction: IDBTransaction) => Result | typeof continueCursor,
  ): Promise<Result> {
    const db = await openShoppingDatabase()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, mode)
      let result: Result
      let failure: unknown

      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("IndexedDB transaction aborted"))

      const request = read(transaction)
      request.onsuccess = () => {
        try {
          const value = apply(request.result, transaction)
          if (value !== continueCursor) result = value
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  }

  const mutationStores = [listStore, historyStore, ...(notifyAnalytics ? [outboxStore] : [])]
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

  return {
    getAll() {
      return transact([listStore], "readonly", tx => tx.objectStore(listStore).index(createdIndex).getAll(), (records: StoredList[]) => (
        records.reverse().map(({ createdAt, list }) => ({ createdAt, list }))
      ))
    },
    get(listId) {
      return transact([listStore], "readonly", tx => tx.objectStore(listStore).get(listId), value => recordFor(value).list)
    },
    create(list, event, mode) {
      let newestCreatedAt = 0
      return transact(mutationStores, "readwrite", tx => tx.objectStore(listStore).index(createdIndex).openCursor(null, "prev"), (cursor, tx) => {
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
        const revision = 1
        tx.objectStore(listStore).add({ id: list.id, createdAt, list, revision } satisfies StoredList)
        saveEvents(tx, [event], revision)
        return list
      }).then(afterCommit)
    },
    update(listId, mutate) {
      return transact(mutationStores, "readwrite", tx => tx.objectStore(listStore).get(listId), (value, tx) => {
        const record = recordFor(value)
        const { list, events } = mutate(record.list)
        if (list === record.list && !events.length) return list
        const revision = (record.revision ?? 0) + 1
        tx.objectStore(listStore).put({ ...record, list, revision })
        saveEvents(tx, events, revision)
        return list
      }).then(afterCommit)
    },
    recordObservation(event) {
      if (event.name !== "item_check_location_resolved") return Promise.resolve()
      return transact(observationStores, "readwrite", tx => tx.objectStore(historyStore).get(event.checkEventId), (value, tx) => {
        const check = value as StoredShoppingEvent | undefined
        if (check?.name === "shopping_item_marked" && check.listId === event.listId && check.after.id === event.itemId) {
          saveEvents(tx, [event], check.revision)
        }
      }).then(afterCommit)
    },
  }
}
