import { mergeBackup, StaleBackupPreview, type BackupRepository, type BackupSnapshot } from "../../application/data-backup.ts"
import { validateBackupData, type BackupList } from "../../application/data-transfer-schema.ts"
import { TransferError } from "../../application/transfer-json.ts"
import { historyStore, listStore, metadataStore, openShoppingDatabase, outboxStore } from "./database.ts"
import { bumpDatasetVersion, getDatasetVersion, initialDatasetVersion, readDatasetVersion } from "./dataset-version.ts"

export function createIndexedDbBackupRepository(): BackupRepository {
  async function transact<T>(
    mode: IDBTransactionMode,
    apply: (snapshot: BackupSnapshot, transaction: IDBTransaction) => T,
    replace = false,
  ): Promise<T> {
    const db = await openShoppingDatabase()
    return new Promise((resolve, reject) => {
      const stores = [listStore, historyStore, metadataStore, ...(replace ? [outboxStore] : [])]
      const transaction = db.transaction(stores, mode)
      const lists = transaction.objectStore(listStore).getAll()
      const events = transaction.objectStore(historyStore).getAll()
      const version = readDatasetVersion(transaction)
      let result: T
      let error: unknown
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(error ?? transaction.error ?? new TransferError("Não foi possível gravar os dados."))
      version.onsuccess = () => {
        try {
          const data = validateBackupData({
            shoppingLists: lists.result.map(({ createdAt, revision, list }: BackupList) => ({
              createdAt, revision: revision ?? 0, list,
            })),
            shoppingEvents: events.result,
          })
          result = apply({ data, version: version.result ?? initialDatasetVersion }, transaction)
        } catch (failure) {
          error = failure
          transaction.abort()
        }
      }
    })
  }

  return {
    read: () => transact("readonly", snapshot => snapshot),
    version: getDatasetVersion,
    async restore(data, mode, expectedRevision) {
      const imported = validateBackupData(data)
      return transact("readwrite", (current, transaction) => {
        if (current.version.revision !== expectedRevision) {
          throw new StaleBackupPreview("Os dados mudaram. Confira a prévia atualizada.")
        }

        const lists = transaction.objectStore(listStore)
        const events = transaction.objectStore(historyStore)
        let toWrite = imported
        if (mode === "add") {
          const { summary, additions } = mergeBackup(current.data, imported)
          if (summary.conflicts) throw new TransferError("Há registros com o mesmo identificador e conteúdo diferente.")
          if (!summary.newLists && !summary.newEvents) return current.version
          toWrite = additions
        } else {
          lists.clear()
          events.clear()
          transaction.objectStore(outboxStore).clear()
        }

        for (const row of toWrite.shoppingLists) lists.add({ id: row.list.id, ...row })
        for (const event of toWrite.shoppingEvents) events.add(event)
        return bumpDatasetVersion(transaction, current.version, mode === "replace")
      }, mode === "replace")
    },
  }
}
