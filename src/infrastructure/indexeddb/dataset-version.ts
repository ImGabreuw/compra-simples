import type { DatasetVersion } from "../../application/data-backup.ts"
import { TransferError } from "../../application/transfer-json.ts"
import { metadataStore, openShoppingDatabase } from "./database.ts"

export const datasetKey = "dataset"
export const initialDatasetVersion: DatasetVersion = { revision: 0, generation: 0 }

export function readDatasetVersion(transaction: IDBTransaction) {
  return transaction.objectStore(metadataStore).get(datasetKey) as IDBRequest<DatasetVersion | undefined>
}

export function bumpDatasetVersion(transaction: IDBTransaction, previous: DatasetVersion, replace = false): DatasetVersion {
  const version = { revision: previous.revision + 1, generation: previous.generation + Number(replace) }
  if (!Number.isSafeInteger(version.revision) || !Number.isSafeInteger(version.generation)) {
    throw new TransferError("O controle de versões atingiu o limite.")
  }
  transaction.objectStore(metadataStore).put(version, datasetKey)
  return version
}

export async function getDatasetVersion(): Promise<DatasetVersion> {
  const db = await openShoppingDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(metadataStore)
    const request = readDatasetVersion(transaction)
    transaction.oncomplete = () => resolve(request.result ?? initialDatasetVersion)
    transaction.onabort = () => reject(transaction.error)
  })
}
