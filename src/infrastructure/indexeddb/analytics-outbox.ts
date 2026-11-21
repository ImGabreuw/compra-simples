import type { InteractionEvent } from "../../application/analytics.ts"
import type { StoredShoppingEvent } from "../../application/shopping-events.ts"
import { historyStore, openShoppingDatabase, outboxStore } from "./database.ts"

const maxEntries = 1_000
const maxAgeMs = 7 * 24 * 60 * 60 * 1_000
export const interactionEventVersion = 1

type StoredInteraction = { event: InteractionEvent; occurredAt: number; schemaVersion: typeof interactionEventVersion }

type OutboxEntry = {
  enqueuedAt: number
  offset: number
  source: { shoppingEventId: string } | StoredInteraction
}

export type AnalyticsSource = StoredShoppingEvent | StoredInteraction

export function trimAnalyticsOutbox(store: IDBObjectStore, now: number) {
  const count = store.count()
  count.onsuccess = () => {
    let excess = count.result - maxEntries
    const oldest = store.openCursor()
    oldest.onsuccess = () => {
      const cursor = oldest.result
      if (!cursor) return
      const entry = cursor.value as OutboxEntry
      if (excess <= 0 && now - entry.enqueuedAt <= maxAgeMs) return
      cursor.delete()
      excess--
      cursor.continue()
    }
  }
}

export function queueShoppingEvent(store: IDBObjectStore, event: StoredShoppingEvent) {
  store.add({ enqueuedAt: event.occurredAt, offset: 0, source: { shoppingEventId: event.id } } satisfies OutboxEntry)
}

export async function queueInteraction(event: InteractionEvent): Promise<void> {
  const db = await openShoppingDatabase()
  const now = Date.now()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(outboxStore, "readwrite")
    const store = transaction.objectStore(outboxStore)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    store.add({
      enqueuedAt: now,
      offset: 0,
      source: { event, occurredAt: now, schemaVersion: interactionEventVersion },
    } satisfies OutboxEntry)
    trimAnalyticsOutbox(store, now)
  })
}

export async function claimProjection<T>(
  project: (source: AnalyticsSource, offset: number) => { value: T; hasNext?: boolean } | undefined,
): Promise<{ value?: T } | null> {
  const db = await openShoppingDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([outboxStore, historyStore], "readwrite")
    const oldest = transaction.objectStore(outboxStore).openCursor()
    let claimed: { value?: T } | null = null
    transaction.oncomplete = () => resolve(claimed)
    transaction.onabort = () => reject(transaction.error)

    oldest.onsuccess = () => {
      const cursor = oldest.result
      if (!cursor) return
      const entry = cursor.value as OutboxEntry
      claimed = {}
      if (Date.now() - entry.enqueuedAt > maxAgeMs) {
        cursor.delete()
        return
      }

      function claim(position: IDBCursorWithValue, source: AnalyticsSource | undefined) {
        try {
          const projection = source && project(source, entry.offset)
          if (projection?.hasNext) position.update({ ...entry, offset: entry.offset + 1 })
          else position.delete()
          if (projection) claimed = { value: projection.value }
          else console.warn("Compra Simples analytics: unsupported outbox entry")
        } catch {
          // An unreadable event must leave the queue without affecting shopping.
          console.warn("Compra Simples analytics: invalid outbox entry")
          position.delete()
        }
      }

      if ("shoppingEventId" in entry.source) {
        const event = transaction.objectStore(historyStore).get(entry.source.shoppingEventId)
        event.onsuccess = () => claim(cursor, event.result)
      } else {
        claim(cursor, entry.source)
      }
    }
  })
}
