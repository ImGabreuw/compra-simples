export const listStore = "shopping-lists"
export const createdIndex = "created-at"
export const historyStore = "shopping-events"
export const outboxStore = "analytics-outbox"

let opening: Promise<IDBDatabase> | undefined

export function openShoppingDatabase(): Promise<IDBDatabase> {
  if (opening) return opening

  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("compra-simples", 2)
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result
      if (oldVersion < 1) {
        db.createObjectStore(listStore, { keyPath: "id" }).createIndex(createdIndex, "createdAt")
      }
      db.createObjectStore(historyStore, { keyPath: "id" }).createIndex("list-id", "listId")
      db.createObjectStore(outboxStore, { autoIncrement: true })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        opening = undefined
      }
      db.onclose = () => { opening = undefined }
      resolve(db)
    }
  }).catch(error => {
    opening = undefined
    throw error
  })
  return opening
}
