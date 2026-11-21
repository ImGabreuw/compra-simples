import type { BackupData } from "./data-transfer-schema.ts"
import { sameRecord, validateBackupData } from "./data-transfer-schema.ts"
import { TransferError } from "./transfer-json.ts"

export type DatasetVersion = { revision: number; generation: number }
export type BackupMode = "add" | "replace"
export type BackupSnapshot = { data: BackupData; version: DatasetVersion }
export type ImportSummary = { newLists: number; identicalLists: number; newEvents: number; conflicts: number }

export interface BackupRepository {
  read(): Promise<BackupSnapshot>
  version(): Promise<DatasetVersion>
  restore(data: BackupData, mode: BackupMode, revision: number): Promise<DatasetVersion>
}

export class StaleBackupPreview extends TransferError {}

export function mergeBackup(current: BackupData, incoming: BackupData) {
  const data: BackupData = {
    shoppingLists: [...current.shoppingLists],
    shoppingEvents: [...current.shoppingEvents],
  }
  let conflicts = 0
  function add<T>(saved: T[], imported: T[], identify: (row: T) => string) {
    const previous = new Map(saved.map(row => [identify(row), row]))
    let identical = 0
    const additions: T[] = []
    for (const row of imported) {
      const existing = previous.get(identify(row))
      if (!existing) additions.push(row)
      else if (sameRecord(existing, row)) identical++
      else conflicts++
    }
    return { additions, identical }
  }

  const lists = add(data.shoppingLists, incoming.shoppingLists, row => row.list.id)
  const events = add(data.shoppingEvents, incoming.shoppingEvents, row => row.id)
  const additions = { shoppingLists: lists.additions, shoppingEvents: events.additions }
  for (const row of additions.shoppingLists) data.shoppingLists.push(row)
  for (const row of additions.shoppingEvents) data.shoppingEvents.push(row)
  if (!conflicts) {
    try {
      validateBackupData(data)
    } catch (error) {
      if (!(error instanceof TransferError)) throw error
      conflicts++
    }
  }
  const summary: ImportSummary = {
    newLists: lists.additions.length,
    identicalLists: lists.identical,
    newEvents: events.additions.length,
    conflicts,
  }
  return { summary, additions }
}
