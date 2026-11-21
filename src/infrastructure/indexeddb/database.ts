export const listStore = "shopping-lists"
export const createdIndex = "created-at"
export const historyStore = "shopping-events"
export const outboxStore = "analytics-outbox"
export const metadataStore = "dataset-metadata"

let opening: Promise<IDBDatabase> | undefined

export function openShoppingDatabase(): Promise<IDBDatabase> {
  if (opening) return opening

  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("compra-simples", 3)
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result
      if (oldVersion < 1) {
        db.createObjectStore(listStore, { keyPath: "id" }).createIndex(createdIndex, "createdAt")
      }
      if (oldVersion < 2) {
        db.createObjectStore(historyStore, { keyPath: "id" }).createIndex("list-id", "listId")
        db.createObjectStore(outboxStore, { autoIncrement: true })
      }
      db.createObjectStore(metadataStore)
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
