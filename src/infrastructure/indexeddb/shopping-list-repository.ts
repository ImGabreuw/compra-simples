import type { ShoppingListRepository } from "../../application/shopping-list-repository.ts"
import type { ShoppingList } from "../../domain/shopping-list.ts"

const databaseName = "compra-simples"
const storeName = "shopping-lists"
const createdIndex = "created-at"

type StoredList = { id: string; createdAt: number; list: ShoppingList }

export function createIndexedDbShoppingListRepository(): ShoppingListRepository {
  let opening: Promise<IDBDatabase> | undefined

  function connect() {
    if (opening) return opening

    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName, { keyPath: "id" })
        store.createIndex(createdIndex, "createdAt")
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          opening = undefined
        }
        resolve(db)
      }
    }).catch(error => {
      opening = undefined
      throw error
    })
    return opening
  }

  async function transact<Read, Result>(
    mode: IDBTransactionMode,
    read: (store: IDBObjectStore) => IDBRequest<Read>,
    apply: (value: Read, store: IDBObjectStore) => Result,
  ): Promise<Result> {
    const db = await connect()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode)
      const store = transaction.objectStore(storeName)
      let result: Result
      let failure: unknown

      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("IndexedDB transaction aborted"))

      const request = read(store)
      request.onsuccess = () => {
        try {
          result = apply(request.result, store)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  }

  const latest = (store: IDBObjectStore) => store.index(createdIndex).openCursor(null, "prev")

  return {
    getCurrent() {
      return transact("readonly", latest, cursor => {
        const record = cursor?.value as StoredList | undefined
        return record?.list ?? null
      })
    },
    create(list) {
      return transact("readwrite", latest, (cursor, store) => {
        const current = cursor?.value as StoredList | undefined
        if (current && current.list.status !== "completed") return current.list
        const createdAt = Math.max(Date.now(), (current?.createdAt ?? 0) + 1)
        store.add({ id: list.id, createdAt, list } satisfies StoredList)
        return list
      })
    },
    update(listId, change) {
      return transact("readwrite", store => store.get(listId), (value, store) => {
        const record = value as StoredList | undefined
        if (!record) throw new Error("Shopping list not found")
        const list = change(record.list)
        store.put({ ...record, list })
        return list
      })
    },
  }
}
