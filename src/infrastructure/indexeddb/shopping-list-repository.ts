import type { SavedShoppingList, ShoppingListRepository } from "../../application/shopping-list-repository.ts"

const databaseName = "compra-simples"
const storeName = "shopping-lists"
const createdIndex = "created-at"
const continueCursor = Symbol("continue cursor")

type StoredList = SavedShoppingList & { id: string }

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
    apply: (value: Read, store: IDBObjectStore) => Result | typeof continueCursor,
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
          const value = apply(request.result, store)
          if (value !== continueCursor) result = value
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  }

  const latest = (store: IDBObjectStore) => store.index(createdIndex).openCursor(null, "prev")

  return {
    getAll() {
      return transact("readonly", store => store.index(createdIndex).getAll(), (records: StoredList[]) => (
        records.reverse().map(({ createdAt, list }) => ({ createdAt, list }))
      ))
    },
    get(listId) {
      return transact("readonly", store => store.get(listId), value => {
        const record = value as StoredList | undefined
        if (!record?.list) throw new Error("Shopping list not found")
        return record.list
      })
    },
    create(list, mode) {
      let newestCreatedAt = 0
      return transact("readwrite", latest, (cursor, store) => {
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
        store.add({ id: list.id, createdAt, list } satisfies StoredList)
        return list
      })
    },
    update(listId, change) {
      return transact("readwrite", store => store.get(listId), (value, store) => {
        const record = value as StoredList | undefined
        if (!record?.list) throw new Error("Shopping list not found")
        const list = change(record.list)
        store.put({ ...record, list })
        return list
      })
    },
  }
}
