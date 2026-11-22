export type ShoppingList = {
  id: string
  status: "planning" | "shopping" | "review" | "completed"
  items: ShoppingItem[]
  archived?: boolean
  completedAt?: number
}

export type ItemUnit = "un" | "kg"

export const gramsPerKilogram = 1000

export type ShoppingItem = {
  id: string
  name: string
  // Weight items store quantities in grams and prices for the entire portion.
  // Items without this tag use the original count and per-unit price.
  quantityUnit?: "kg"
  plannedQuantity: number | null
  plannedQuantitySource?: "default" | "entered" | "copied"
  desiredUnitPriceCents?: number | null
  checked: boolean
  purchasedQuantity: number | null
  unitPriceCents: number | null
  unitPriceSource?: "reference" | "entered"
}

export class ShoppingListError extends Error {}

export function createShoppingList(id: string): ShoppingList {
  return { id, status: "planning", items: [] }
}

export function addPlannedItem(
  list: ShoppingList,
  id: string,
  name: string,
  quantity?: number,
  desiredUnitPriceCents: number | null = null,
  quantitySource: ShoppingItem["plannedQuantitySource"] = quantity === undefined ? "default" : "entered",
  unit: ItemUnit = "un",
): ShoppingList {
  if (list.status !== "shopping") requireStatus(list, "planning")
  const initialQuantity = quantity ?? (unit === "kg" ? 0 : 1)
  const item = createPlannedItem(id, name, initialQuantity, desiredUnitPriceCents, quantitySource, unit)
  const updated = { ...list, items: [...list.items, item] }
  getEstimatedTotals(updated)
  return updated
}

export function duplicateCompletedList(source: ShoppingList, id: string, newItemId: () => string): ShoppingList {
  requireStatus(source, "completed")
  const items = source.items.map(item => createPlannedItem(
    newItemId(),
    item.name,
    item.plannedQuantity ?? item.purchasedQuantity ?? 1,
    item.desiredUnitPriceCents ?? (item.plannedQuantity === null && item.checked ? item.unitPriceCents : null),
    "copied",
    item.quantityUnit,
  ))
  const list = { ...createShoppingList(id), items }
  getEstimatedTotals(list)
  return list
}

export function setPlannedQuantity(list: ShoppingList, id: string, quantity: number): ShoppingList {
  if (list.status !== "shopping") requireStatus(list, "planning")
  requireQuantity(quantity)
  const updated = changeItem(list, id, item => ({
    ...item,
    plannedQuantity: quantity,
    plannedQuantitySource: "entered",
    purchasedQuantity: item.purchasedQuantity !== null && item.purchasedQuantity === item.plannedQuantity
      ? quantity
      : item.purchasedQuantity,
  }))
  getEstimatedTotals(updated)
  getPurchaseTotals(updated)
  return updated
}

export function setDesiredUnitPrice(list: ShoppingList, id: string, priceCents: number | null): ShoppingList {
  if (list.status !== "shopping") requireStatus(list, "planning")
  requirePrice(priceCents)
  const updated = changeItem(list, id, item => {
    const followsReference = list.status === "shopping" && item.unitPriceSource !== "entered"
      && item.unitPriceCents === (item.desiredUnitPriceCents ?? null)
    return {
      ...item,
      desiredUnitPriceCents: priceCents,
      unitPriceCents: followsReference ? priceCents : item.unitPriceCents,
      unitPriceSource: followsReference ? (priceCents === null ? undefined : "reference") : item.unitPriceSource,
    }
  })
  getEstimatedTotals(updated)
  getPurchaseTotals(updated)
  return updated
}

export function removePlannedItem(list: ShoppingList, id: string): ShoppingList {
  if (list.status !== "shopping") requireStatus(list, "planning")
  const items = list.items.filter(item => item.id !== id)
  if (items.length === list.items.length) return list
  return { ...list, items, status: items.length ? list.status : "planning" }
}

export function startShopping(list: ShoppingList): ShoppingList {
  requireStatus(list, "planning")
  if (!list.items.length) throw new ShoppingListError("Adicione um produto para iniciar a compra.")
  return { ...list, status: "shopping" }
}

export function setItemChecked(list: ShoppingList, id: string, checked: boolean): ShoppingList {
  if (list.status !== "shopping" && list.status !== "review") {
    throw new ShoppingListError("Abra a compra para marcar os itens.")
  }

  const updated = changeItem(list, id, item => ({
    ...item,
    checked,
    purchasedQuantity: checked
      ? item.purchasedQuantity ?? item.plannedQuantity ?? 1
      : item.purchasedQuantity,
    unitPriceCents: checked
      ? item.unitPriceCents ?? item.desiredUnitPriceCents ?? null
      : item.unitPriceCents,
    unitPriceSource: checked && item.unitPriceCents === null && item.desiredUnitPriceCents != null
      ? "reference"
      : item.unitPriceSource,
  }))
  getPurchaseTotals(updated)
  return updated
}

export function startReview(list: ShoppingList): ShoppingList {
  requireStatus(list, "shopping")
  return { ...list, status: "review" }
}

export function resumeShopping(list: ShoppingList): ShoppingList {
  requireStatus(list, "review")
  return { ...list, status: "shopping" }
}

export type PurchaseDetails = { quantity: number; unitPriceCents: number | null; priceEntered?: boolean }

export function setPurchaseDetails(
  list: ShoppingList,
  id: string,
  { quantity, unitPriceCents, priceEntered }: PurchaseDetails,
): ShoppingList {
  requireStatus(list, "review")
  requireQuantity(quantity)
  requirePrice(unitPriceCents)
  const updated = changeItem(list, id, item => {
    if (!item.checked) throw new ShoppingListError("Marque o item como comprado para editar.")
    const unitPriceSource = unitPriceCents === null
      ? undefined
      : priceEntered || unitPriceCents !== item.unitPriceCents ? "entered" : item.unitPriceSource
    return { ...item, purchasedQuantity: quantity, unitPriceCents, unitPriceSource }
  })
  getPurchaseTotals(updated)
  return updated
}

export function getItemSubtotal(item: ShoppingItem): number | null {
  if (!item.checked || item.purchasedQuantity === null || item.unitPriceCents === null) return null
  return item.quantityUnit === "kg" ? item.unitPriceCents : item.purchasedQuantity * item.unitPriceCents
}

export function getEstimatedItemSubtotal(item: ShoppingItem): number | null {
  if (item.plannedQuantity === null || item.desiredUnitPriceCents == null) return null
  return item.quantityUnit === "kg" ? item.desiredUnitPriceCents : item.plannedQuantity * item.desiredUnitPriceCents
}

export function getPricePerKilogramCents(portionCents: number | null | undefined, grams: number | null): bigint | null {
  if (portionCents == null || grams === null || grams <= 0) return null
  const weight = BigInt(grams)
  return (BigInt(portionCents) * BigInt(gramsPerKilogram) + weight / 2n) / weight
}

export function getEstimatedTotals(list: ShoppingList) {
  let totalCents = 0
  let pendingCount = 0

  for (const item of list.items) {
    if (item.plannedQuantity === null) continue
    const subtotal = getEstimatedItemSubtotal(item)
    if (subtotal === null) pendingCount++
    else totalCents += subtotal
  }

  if (!Number.isSafeInteger(totalCents)) throw new ShoppingListError("O total ultrapassa o valor permitido.")
  return { totalCents, pendingCount }
}

export function getPurchaseTotals(list: ShoppingList) {
  let totalCents = 0
  let pendingCount = 0
  let unboughtCount = 0

  for (const item of list.items) {
    if (!item.checked) {
      unboughtCount++
      continue
    }
    const subtotal = getItemSubtotal(item)
    if (subtotal === null) pendingCount++
    else totalCents += subtotal
  }

  if (!Number.isSafeInteger(totalCents)) throw new ShoppingListError("O total ultrapassa o valor permitido.")
  return { totalCents, pendingCount, unboughtCount }
}

export function completeShoppingList(list: ShoppingList): ShoppingList {
  requireStatus(list, "review")
  if (!list.items.some(item => item.checked)) {
    throw new ShoppingListError("Marque pelo menos um item para concluir.")
  }
  if (getPurchaseTotals(list).pendingCount) {
    throw new ShoppingListError("Informe o preço de todos os itens comprados para concluir.")
  }
  return { ...list, status: "completed" }
}

function requireStatus(list: ShoppingList, status: ShoppingList["status"]) {
  if (list.status !== status) throw new ShoppingListError("Esta ação não está disponível nesta etapa.")
}

function requireQuantity(quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new ShoppingListError("Informe uma quantidade inteira maior que zero.")
  }
}

function requirePrice(priceCents: number | null) {
  if (priceCents !== null && (!Number.isSafeInteger(priceCents) || priceCents < 0)) {
    throw new ShoppingListError("Informe um preço válido.")
  }
}

function changeItem(list: ShoppingList, id: string, change: (item: ShoppingItem) => ShoppingItem): ShoppingList {
  if (!list.items.some(item => item.id === id)) throw new ShoppingListError("Produto não encontrado.")
  return { ...list, items: list.items.map(item => item.id === id ? change(item) : item) }
}

function createPlannedItem(
  id: string,
  name: string,
  plannedQuantity: number,
  desiredUnitPriceCents: number | null,
  plannedQuantitySource: ShoppingItem["plannedQuantitySource"],
  unit: ItemUnit = "un",
): ShoppingItem {
  requireQuantity(plannedQuantity)
  requirePrice(desiredUnitPriceCents)
  const trimmedName = name.trim()
  if (!trimmedName) throw new ShoppingListError("Informe o nome do produto.")
  return {
    id,
    name: trimmedName,
    ...(unit === "kg" && { quantityUnit: unit }),
    plannedQuantity,
    plannedQuantitySource: unit === "kg" && plannedQuantitySource === "default" ? "entered" : plannedQuantitySource,
    desiredUnitPriceCents,
    checked: false,
    purchasedQuantity: null,
    unitPriceCents: null,
  }
}
