import type { ShoppingList } from "../domain/shopping-list.ts"

export type SavedShoppingList = { createdAt: number; list: ShoppingList }

export interface ShoppingListRepository {
  getAll(): Promise<SavedShoppingList[]>
  get(listId: string): Promise<ShoppingList>
  create(list: ShoppingList, mode?: "reuse-draft"): Promise<ShoppingList>
  update(listId: string, change: (list: ShoppingList) => ShoppingList): Promise<ShoppingList>
}
