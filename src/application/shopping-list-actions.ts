import {
  addPlannedItem,
  completeShoppingList,
  createShoppingList,
  duplicateCompletedList,
  getItemSubtotal,
  getPurchaseTotals,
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
import type { ItemUnit, PurchaseDetails, ShoppingItem, ShoppingList } from "../domain/shopping-list.ts"
import { groceryNames } from "../domain/grocery-names.ts"
import { buildProductSuggestionIndex } from "./product-suggestions.ts"
import { shoppingEventVersion, type CheckLocation, type ShoppingEvent, type ShoppingEventData } from "./shopping-events.ts"
import type { ShoppingListChange, ShoppingListRepository } from "./shopping-list-repository.ts"

export function createShoppingListActions(
  repository: ShoppingListRepository,
  newId: () => string,
  locate: () => Promise<CheckLocation> = async () => ({ result: "unsupported" }),
) {
  function event(list: ShoppingList, data: ShoppingEventData): ShoppingEvent {
    return {
      ...data,
      id: newId(),
      listId: list.id,
      stage: list.status,
      occurredAt: Date.now(),
      currency: "BRL",
      schemaVersion: shoppingEventVersion,
    }
  }

  function create(list: ShoppingList, name: "list_created" | "list_duplicated", mode?: "reuse-draft" | "import") {
    return repository.create(list, event(list, { name, list }), mode)
  }

  function edit(listId: string, mutate: (list: ShoppingList) => ShoppingListChange) {
    return repository.update(listId, list => {
      if (list.archived) throw new ShoppingListError("Restaure a lista para editá-la.")
      return mutate(list)
    })
  }

  function stage(listId: string, change: (list: ShoppingList) => ShoppingList) {
    return edit(listId, list => ({ list: change(list), events: [] }))
  }

  function purchasedDetailsChanged(before: ShoppingItem, after: ShoppingItem) {
    return before.purchasedQuantity !== after.purchasedQuantity
      || before.unitPriceCents !== after.unitPriceCents
      || before.unitPriceSource !== after.unitPriceSource
  }

  function reviewedItem(previous: ShoppingList, list: ShoppingList, itemId: string): ShoppingEvent[] {
    const before = previous.items.find(item => item.id === itemId)!
    const after = list.items.find(item => item.id === itemId)!
    return purchasedDetailsChanged(before, after)
      ? [event(previous, { name: "review_item_updated", before, after })]
      : []
  }

  async function captureLocation(list: ShoppingList, check: ShoppingEvent, itemId: string) {
    const location = await locate().catch(() => ({ result: "unavailable" } as const))
    const observedAt = Date.now()
    await repository.recordObservation(event(list, {
      name: "item_check_location_resolved",
      checkEventId: check.id,
      itemId,
      observedAt,
      location,
    }))
  }

  return {
    open: () => create(createShoppingList(newId()), "list_created", "reuse-draft"),
    newList: () => create(createShoppingList(newId()), "list_created"),
    importDraft: (list: ShoppingList) => create(list, "list_created", "import"),
    async buyAgain(list: ShoppingList) {
      return create(duplicateCompletedList(list, newId(), newId), "list_duplicated")
    },
    listSaved: () => repository.getAll(),
    async loadProductSuggestions() {
      return buildProductSuggestionIndex(await repository.getAll(), groceryNames)
    },
    openSaved: (listId: string) => repository.get(listId),
    archive(listId: string) {
      return repository.update(listId, list => {
        if (list.status === "completed") throw new ShoppingListError("A compra já foi concluída.")
        if (list.archived) return { list, events: [] }
        return { list: { ...list, archived: true }, events: [event(list, { name: "list_archived" })] }
      })
    },
    restore(listId: string) {
      return repository.update(listId, list => {
        if (!list.archived) return { list, events: [] }
        return { list: { ...list, archived: false }, events: [event(list, { name: "list_restored" })] }
      })
    },
    addItem(
      listId: string,
      name: string,
      quantity: number,
      desiredUnitPriceCents: number | null = null,
      quantitySource: "default" | "entered" = "entered",
      unit: ItemUnit = "un",
    ) {
      return edit(listId, previous => {
        const list = addPlannedItem(previous, newId(), name, quantity, desiredUnitPriceCents, quantitySource, unit)
        return { list, events: [event(previous, { name: "list_item_added", item: list.items[list.items.length - 1] })] }
      })
    },
    setDesiredUnitPrice(listId: string, itemId: string, priceCents: number | null) {
      return edit(listId, previous => {
        const list = setDesiredUnitPrice(previous, itemId, priceCents)
        const before = previous.items.find(item => item.id === itemId)!
        const after = list.items.find(item => item.id === itemId)!
        const changed = (before.desiredUnitPriceCents ?? null) !== priceCents
          || (before.unitPriceCents !== after.unitPriceCents)
        const events = changed ? [event(previous, { name: "list_item_updated", field: "price", before, after })] : []
        return { list: changed ? list : previous, events }
      })
    },
    setPlannedQuantity(listId: string, itemId: string, quantity: number) {
      return edit(listId, previous => {
        const list = setPlannedQuantity(previous, itemId, quantity)
        const before = previous.items.find(item => item.id === itemId)!
        const after = list.items.find(item => item.id === itemId)!
        const changed = before.plannedQuantity !== after.plannedQuantity
          || before.plannedQuantitySource !== after.plannedQuantitySource
        const events = changed ? [event(previous, { name: "list_item_updated", field: "quantity", before, after })] : []
        return { list: changed ? list : previous, events }
      })
    },
    removeItem(listId: string, itemId: string) {
      return edit(listId, previous => {
        const list = removePlannedItem(previous, itemId)
        const item = previous.items.find(candidate => candidate.id === itemId)
        return item ? { list, events: [event(previous, { name: "list_item_removed", item })] } : { list: previous, events: [] }
      })
    },
    startShopping: (listId: string) => stage(listId, startShopping),
    async setItemChecked(listId: string, itemId: string, checked: boolean) {
      let check: ShoppingEvent | undefined
      const list = await edit(listId, previous => {
        const list = setItemChecked(previous, itemId, checked)
        const before = previous.items.find(item => item.id === itemId)!
        const after = list.items.find(item => item.id === itemId)!
        if (before.checked === checked) return { list: previous, events: [] }
        const result = event(previous, { name: checked ? "shopping_item_marked" : "shopping_item_unmarked", before, after })
        if (checked && previous.status === "shopping") check = result
        return { list, events: [result] }
      })
      if (check) void captureLocation(list, check, itemId).catch(() => undefined)
      return list
    },
    startReview: (listId: string) => stage(listId, startReview),
    resumeShopping: (listId: string) => stage(listId, resumeShopping),
    savePurchaseDetails(listId: string, itemId: string, details: PurchaseDetails) {
      return edit(listId, previous => {
        const list = setPurchaseDetails(previous, itemId, details)
        const events = reviewedItem(previous, list, itemId)
        return { list: events.length ? list : previous, events }
      })
    },
    complete(listId: string, receipt: Record<string, PurchaseDetails>) {
      return edit(listId, previous => {
        let reviewed = previous
        const events: ShoppingEvent[] = []
        for (const [itemId, details] of Object.entries(receipt)) {
          const updated = setPurchaseDetails(reviewed, itemId, details)
          events.push(...reviewedItem(reviewed, updated, itemId))
          reviewed = updated
        }
        const list = { ...completeShoppingList(reviewed), completedAt: Date.now() }
        const { totalCents, unboughtCount } = getPurchaseTotals(list)
        const itemSubtotalsCents = Object.fromEntries(list.items.map(item => [item.id, getItemSubtotal(item)]))
        events.push(event(previous, { name: "purchase_completed", list, totalCents, unboughtCount, itemSubtotalsCents }))
        return { list, events }
      })
    },
  }
}

export type ShoppingListActions = ReturnType<typeof createShoppingListActions>
