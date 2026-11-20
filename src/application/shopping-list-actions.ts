import {
  addPlannedItem,
  completeShoppingList,
  createShoppingList,
  duplicateCompletedList,
  removePlannedItem,
  resumeShopping,
  setDesiredUnitPrice,
  setItemChecked,
  setPlannedQuantity,
  setPurchaseDetails,
  ShoppingListError,
  startReview,
  startShopping,
} from "../domain/shopping-list.ts"
import type { PurchaseDetails, ShoppingList } from "../domain/shopping-list.ts"
import type { ShoppingListRepository } from "./shopping-list-repository.ts"

export function createShoppingListActions(repository: ShoppingListRepository, newId: () => string) {
  const newList = () => repository.create(createShoppingList(newId()))

  function edit(listId: string, change: (list: ShoppingList) => ShoppingList) {
    return repository.update(listId, list => {
      if (list.archived) throw new ShoppingListError("Restaure a lista para editá-la.")
      return change(list)
    })
  }

  return {
    async open() {
      return (await repository.getCurrent()) ?? repository.create(createShoppingList(newId()), "if-empty")
    },
    newList,
    async buyAgain(list: ShoppingList) {
      return repository.create(duplicateCompletedList(list, newId(), newId))
    },
    listSaved: () => repository.getAll(),
    openSaved: (listId: string) => repository.select(listId),
    archive(listId: string) {
      return repository.update(listId, list => {
        if (list.status === "completed") throw new ShoppingListError("A compra já foi concluída.")
        return { ...list, archived: true }
      })
    },
    restore(listId: string) {
      return repository.update(listId, list => ({ ...list, archived: false }))
    },
    addItem(listId: string, name: string, quantity: number, desiredUnitPriceCents: number | null = null) {
      return edit(listId, list => addPlannedItem(list, newId(), name, quantity, desiredUnitPriceCents))
    },
    setDesiredUnitPrice(listId: string, itemId: string, priceCents: number | null) {
      return edit(listId, list => setDesiredUnitPrice(list, itemId, priceCents))
    },
    setPlannedQuantity(listId: string, itemId: string, quantity: number) {
      return edit(listId, list => setPlannedQuantity(list, itemId, quantity))
    },
    removeItem(listId: string, itemId: string) {
      return edit(listId, list => removePlannedItem(list, itemId))
    },
    startShopping(listId: string) {
      return edit(listId, startShopping)
    },
    setItemChecked(listId: string, itemId: string, checked: boolean) {
      return edit(listId, list => setItemChecked(list, itemId, checked))
    },
    startReview(listId: string) {
      return edit(listId, startReview)
    },
    resumeShopping(listId: string) {
      return edit(listId, resumeShopping)
    },
    savePurchaseDetails(listId: string, itemId: string, details: PurchaseDetails) {
      return edit(listId, list => setPurchaseDetails(list, itemId, details))
    },
    complete(listId: string, receipt: Record<string, PurchaseDetails>) {
      return edit(listId, list => {
        const reviewed = Object.entries(receipt).reduce(
          (current, [itemId, details]) => setPurchaseDetails(current, itemId, details),
          list,
        )
        return { ...completeShoppingList(reviewed), completedAt: Date.now() }
      })
    },
  }
}

export type ShoppingListActions = ReturnType<typeof createShoppingListActions>
