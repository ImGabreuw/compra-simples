import type { SavedShoppingList, ShoppingListRepository } from "../../application/shopping-list-repository.ts"

const databaseName = "compra-simples"
const storeName = "shopping-lists"
const createdIndex = "created-at"
const selectionKey = "current-list"

type StoredList = SavedShoppingList & { id: string }
// This record has no createdAt, so it stays out of the list history index.
type Selection = { id: typeof selectionKey; listId: string }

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
    async getCurrent() {
      const selection = await transact("readonly", store => store.get(selectionKey), value => value as Selection | undefined)
      if (selection) {
        const record = await transact("readonly", store => store.get(selection.listId), value => value as StoredList | undefined)
        if (record) return record.list
      }
      return transact("readonly", latest, cursor => {
        const record = cursor?.value as StoredList | undefined
        return record?.list ?? null
      })
    },
    getAll() {
      return transact("readonly", store => store.index(createdIndex).getAll(), (records: StoredList[]) => (
        records.reverse().map(({ createdAt, list }) => ({ createdAt, list }))
      ))
    },
    select(listId) {
      return transact("readwrite", store => store.get(listId), (value, store) => {
        const record = value as StoredList | undefined
        if (!record?.list) throw new Error("Shopping list not found")
        store.put({ id: selectionKey, listId } satisfies Selection)
        return record.list
      })
    },
    create(list, mode) {
      return transact("readwrite", latest, (cursor, store) => {
        const current = cursor?.value as StoredList | undefined
        if (current && mode === "if-empty") return current.list
        const createdAt = Math.max(Date.now(), (current?.createdAt ?? 0) + 1)
        store.add({ id: list.id, createdAt, list } satisfies StoredList)
        store.put({ id: selectionKey, listId: list.id } satisfies Selection)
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
