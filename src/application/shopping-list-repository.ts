import type { ShoppingList } from "../domain/shopping-list.ts"

export interface ShoppingListRepository {
  getCurrent(): Promise<ShoppingList | null>
  create(list: ShoppingList): Promise<ShoppingList>
  update(listId: string, change: (list: ShoppingList) => ShoppingList): Promise<ShoppingList>
}
