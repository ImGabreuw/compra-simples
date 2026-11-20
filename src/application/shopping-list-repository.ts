import type { ShoppingList } from "../domain/shopping-list.ts"

export type SavedShoppingList = { createdAt: number; list: ShoppingList }

export interface ShoppingListRepository {
  getCurrent(): Promise<ShoppingList | null>
  getAll(): Promise<SavedShoppingList[]>
  select(listId: string): Promise<ShoppingList>
  create(list: ShoppingList, mode?: "if-empty"): Promise<ShoppingList>
  update(listId: string, change: (list: ShoppingList) => ShoppingList): Promise<ShoppingList>
}
