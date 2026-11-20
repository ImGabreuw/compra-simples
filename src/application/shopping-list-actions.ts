import {
  addPlannedItem,
  completeShoppingList,
  createShoppingList,
  removePlannedItem,
  resumeShopping,
  setDesiredUnitPrice,
  setItemChecked,
  setPlannedQuantity,
  setPurchaseDetails,
  setPurchasedQuantity,
  startReview,
  startShopping,
} from "../domain/shopping-list.ts"
import type { PurchaseDetails } from "../domain/shopping-list.ts"
import type { ShoppingListRepository } from "./shopping-list-repository.ts"

export function createShoppingListActions(repository: ShoppingListRepository, newId: () => string) {
  const newList = () => repository.create(createShoppingList(newId()))

  return {
    async open() {
      return (await repository.getCurrent()) ?? newList()
    },
    newList,
    addItem(listId: string, name: string, quantity: number, desiredUnitPriceCents: number | null = null) {
      return repository.update(listId, list => addPlannedItem(list, newId(), name, quantity, desiredUnitPriceCents))
    },
    setDesiredUnitPrice(listId: string, itemId: string, priceCents: number | null) {
      return repository.update(listId, list => setDesiredUnitPrice(list, itemId, priceCents))
    },
    setPlannedQuantity(listId: string, itemId: string, quantity: number) {
      return repository.update(listId, list => setPlannedQuantity(list, itemId, quantity))
    },
    removeItem(listId: string, itemId: string) {
      return repository.update(listId, list => removePlannedItem(list, itemId))
    },
    startShopping(listId: string) {
      return repository.update(listId, startShopping)
    },
    setItemChecked(listId: string, itemId: string, checked: boolean) {
      return repository.update(listId, list => setItemChecked(list, itemId, checked))
    },
    startReview(listId: string) {
      return repository.update(listId, startReview)
    },
    resumeShopping(listId: string) {
      return repository.update(listId, resumeShopping)
    },
    setPurchasedQuantity(listId: string, itemId: string, quantity: number) {
      return repository.update(listId, list => setPurchasedQuantity(list, itemId, quantity))
    },
    savePurchaseDetails(listId: string, itemId: string, details: PurchaseDetails) {
      return repository.update(listId, list => setPurchaseDetails(list, itemId, details))
    },
    complete(listId: string, receipt: Record<string, PurchaseDetails>) {
      return repository.update(listId, list => {
        const reviewed = Object.entries(receipt).reduce(
          (current, [itemId, details]) => setPurchaseDetails(current, itemId, details),
          list,
        )
        return completeShoppingList(reviewed)
      })
    },
  }
}

export type ShoppingListActions = ReturnType<typeof createShoppingListActions>
