import type { ShoppingList } from "../domain/shopping-list.ts"
import type { ShoppingEvent } from "./shopping-events.ts"

export type SavedShoppingList = { createdAt: number; list: ShoppingList }
export type ShoppingListChange = { list: ShoppingList; events: ShoppingEvent[] }

export interface ShoppingListRepository {
  getAll(): Promise<SavedShoppingList[]>
  get(listId: string): Promise<ShoppingList>
  create(list: ShoppingList, event: ShoppingEvent, mode?: "reuse-draft" | "import"): Promise<ShoppingList>
  update(listId: string, mutate: (list: ShoppingList) => ShoppingListChange): Promise<ShoppingList>
  recordObservation(event: ShoppingEvent): Promise<void>
}
