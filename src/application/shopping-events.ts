import type { ShoppingItem, ShoppingList } from "../domain/shopping-list.ts"

export const shoppingEventVersion = 1

type ItemAdded = { name: "list_item_added"; item: ShoppingItem }
type ItemRemoved = { name: "list_item_removed"; item: ShoppingItem }
type ItemChanged =
  | { name: "list_item_updated"; field: "price" | "quantity"; before: ShoppingItem; after: ShoppingItem }
  | { name: "review_item_updated"; before: ShoppingItem; after: ShoppingItem }
  | { name: "shopping_item_marked" | "shopping_item_unmarked"; before: ShoppingItem; after: ShoppingItem }

export type CheckLocation =
  | { result: "available"; latitude: number; longitude: number; accuracy: number }
  | { result: "unsupported" | "denied" | "unavailable" | "timeout" }

export type LocationObservation = {
  name: "item_check_location_resolved"
  checkEventId: string
  itemId: string
  observedAt: number
  location: CheckLocation
}

export type ShoppingEventData =
  | ItemAdded | ItemRemoved | ItemChanged | LocationObservation
  | { name: "list_created" | "list_duplicated"; list: ShoppingList }
  | { name: "purchase_completed"; list: ShoppingList; totalCents: number; unboughtCount: number; itemSubtotalsCents: Record<string, number | null> }
  | { name: "list_archived" | "list_restored" }

export type ShoppingEvent = ShoppingEventData & {
  id: string
  listId: string
  occurredAt: number
  currency: "BRL"
  schemaVersion: typeof shoppingEventVersion
  stage: ShoppingList["status"]
}

export type StoredShoppingEvent = ShoppingEvent & { revision: number }
