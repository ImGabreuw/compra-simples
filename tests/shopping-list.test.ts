import assert from "node:assert/strict"
import { test } from "node:test"
import {
  addPlannedItem, completeShoppingList, createShoppingList,
  getEstimatedTotals, getItemSubtotal, getPurchaseTotals, setDesiredUnitPrice, setItemChecked, setPlannedQuantity,
  resumeShopping, setPurchaseDetails, startReview, startShopping,
} from "../src/domain/shopping-list.ts"

test("a planned item starts at one unit and trims its name", () => {
  const list = addPlannedItem(createShoppingList("list"), "eggs", "  Ovos  ")
  assert.equal(list.items[0]?.name, "Ovos")
  assert.equal(list.items[0]?.plannedQuantity, 1)
  assert.equal(list.items[0]?.plannedQuantitySource, "default")
  assert.throws(() => addPlannedItem(list, "invalid", "  "), /nome/)
  for (const quantity of [0, -2, 0.5, NaN]) {
    assert.throws(() => setPlannedQuantity(list, "eggs", quantity), /quantidade inteira/)
  }
})

test("an optional desired unit price is copied to the purchase when the item is checked", () => {
  let list = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 12, 125)
  assert.equal(list.items[0]?.desiredUnitPriceCents, 125)
  list = setItemChecked(startShopping(list), "eggs", true)
  assert.equal(list.items[0]?.unitPriceCents, 125)
  assert.equal(getPurchaseTotals(list).totalCents, 1500)
})

test("estimates distinguish unknown prices, zero and quantities without counting checked items twice", () => {
  let list = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 12, 125)
  list = addPlannedItem(list, "rice", "Arroz")
  list = addPlannedItem(list, "free", "Amostra", 1, 0)
  assert.deepEqual(getEstimatedTotals(list), { totalCents: 1500, pendingCount: 1 })
  list = setPlannedQuantity(list, "eggs", 6)
  assert.deepEqual(getEstimatedTotals(list), { totalCents: 750, pendingCount: 1 })
  list = setItemChecked(startShopping(list), "eggs", true)
  assert.deepEqual(getEstimatedTotals(list), { totalCents: 750, pendingCount: 1 })
})

test("shopping price corrections and clearing a price survive unchecking and rechecking", () => {
  let list = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 12, 125)
  list = setItemChecked(startShopping(list), "eggs", true)
  list = setDesiredUnitPrice(list, "eggs", 100)
  assert.equal(list.items[0]?.checked, true)
  assert.equal(getEstimatedTotals(list).totalCents, 1200)
  assert.equal(getPurchaseTotals(list).totalCents, 1200)
  list = setItemChecked(list, "eggs", false)
  list = setDesiredUnitPrice(list, "eggs", 90)
  list = setItemChecked(list, "eggs", true)
  assert.equal(list.items[0]?.unitPriceCents, 90)
  list = setDesiredUnitPrice(list, "eggs", null)
  assert.deepEqual(getEstimatedTotals(list), { totalCents: 0, pendingCount: 1 })
  assert.equal(getPurchaseTotals(list).pendingCount, 1)
})

test("review can correct the paid price while keeping the desired price", () => {
  const planned = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 12, 125)
  let list = startReview(setItemChecked(startShopping(planned), "eggs", true))
  list = setPurchaseDetails(list, "eggs", { quantity: 6, unitPriceCents: 100 })
  list = setItemChecked(setItemChecked(list, "eggs", false), "eggs", true)
  assert.equal(list.items[0]?.desiredUnitPriceCents, 125)
  assert.equal(list.items[0]?.unitPriceCents, 100)
  assert.equal(getPurchaseTotals(completeShoppingList(list)).totalCents, 600)
  assert.throws(() => setDesiredUnitPrice(list, "eggs", 50), /nesta etapa/)
})

test("an explicitly entered price equal to the reference survives later reference edits", () => {
  const planned = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 1, 125)
  const review = startReview(setItemChecked(startShopping(planned), "eggs", true))
  const confirmed = setPurchaseDetails(review, "eggs", { quantity: 1, unitPriceCents: 125, priceEntered: true })
  const updated = setDesiredUnitPrice(resumeShopping(confirmed), "eggs", 100)
  assert.equal(updated.items[0]?.desiredUnitPriceCents, 100)
  assert.equal(updated.items[0]?.unitPriceCents, 125)
  assert.equal(updated.items[0]?.unitPriceSource, "entered")
})

test("lists saved before desired prices were added remain usable", () => {
  const oldList = shoppingList()
  for (const item of oldList.items) delete item.desiredUnitPriceCents
  assert.deepEqual(getEstimatedTotals(oldList), { totalCents: 0, pendingCount: 2 })
  const updated = setDesiredUnitPrice(oldList, "eggs", 125)
  assert.equal(setItemChecked(updated, "eggs", true).items[0]?.unitPriceCents, 125)
})

test("desired price updates reject invalid prices and totals outside integer precision", () => {
  const list = addPlannedItem(createShoppingList("list"), "eggs", "Ovos", 2)
  for (const price of [-1, 1.5, NaN, Infinity]) {
    assert.throws(() => setDesiredUnitPrice(list, "eggs", price), /preço válido/)
  }
  assert.throws(() => setDesiredUnitPrice(list, "eggs", Number.MAX_SAFE_INTEGER), /total ultrapassa/)
  assert.throws(() => addPlannedItem(list, "large", "Grande", 2, Number.MAX_SAFE_INTEGER), /total ultrapassa/)
})

function shoppingList() {
  let list = createShoppingList("list")
  list = addPlannedItem(list, "eggs", "Ovos", 12)
  list = addPlannedItem(list, "rice", "Arroz")
  return startShopping(list)
}

test("a check uses the planned quantity and repeated writes set the same state", () => {
  let list = setItemChecked(shoppingList(), "eggs", true)
  list = setItemChecked(list, "eggs", true)
  assert.equal(list.items[0]?.purchasedQuantity, 12)
  assert.equal(list.items[0]?.checked, true)
  list = setItemChecked(list, "eggs", false)
  assert.equal(list.items[0]?.checked, false)
  assert.equal(list.items[1]?.checked, false)
})

test("adding a list item during shopping preserves the checks and keeps the purchase open", () => {
  const shopping = setItemChecked(shoppingList(), "eggs", true)
  const updated = addPlannedItem(shopping, "bananas", "Bananas", 3)

  assert.equal(updated.status, "shopping")
  assert.deepEqual(updated.items[0], shopping.items[0])
  assert.equal(updated.items[2]?.plannedQuantity, 3)
  assert.equal(updated.items[2]?.checked, false)
  assert.equal(setItemChecked(updated, "bananas", true).items[2]?.purchasedQuantity, 3)
  assert.throws(() => addPlannedItem(startReview(updated), "extra", "Extra"), /nesta etapa/)
})

test("review records only checked purchases, including extras saved by older versions", () => {
  let list = startReview(setItemChecked(shoppingList(), "eggs", true))
  list = setPurchaseDetails(list, "eggs", { quantity: 6, unitPriceCents: 125 })
  list.items.push({
    id: "milk", name: "Leite", plannedQuantity: null, checked: true,
    purchasedQuantity: 1, unitPriceCents: null,
  })
  list = startReview(resumeShopping(list))
  assert.equal(list.items[0]?.plannedQuantity, 12)
  assert.equal(getItemSubtotal(list.items[0]!), 750)
  assert.equal(list.items[2]?.plannedQuantity, null)
  assert.equal(list.items[2]?.purchasedQuantity, 1)
  assert.deepEqual(getPurchaseTotals(list), { totalCents: 750, pendingCount: 1, unboughtCount: 1 })
  assert.throws(() => completeShoppingList(list), /preço de todos/)
  list = completeShoppingList(setPurchaseDetails(list, "milk", { quantity: 1, unitPriceCents: 590 }))
  assert.equal(list.status, "completed")
  assert.deepEqual(getPurchaseTotals(list), { totalCents: 1340, pendingCount: 0, unboughtCount: 1 })
  assert.throws(() => setItemChecked(list, "eggs", false), /Abra a compra/)
})

test("resuming from review keeps checkout edits and lets shopping continue", () => {
  let list = setItemChecked(shoppingList(), "eggs", true)
  list = setPurchaseDetails(startReview(list), "eggs", { quantity: 6, unitPriceCents: 125 })
  const reviewedItem = list.items[0]
  list = resumeShopping(list)
  assert.equal(list.status, "shopping")
  assert.deepEqual(list.items[0], reviewedItem)
  list = addPlannedItem(list, "coffee", "Café", 1, 2300)
  list = setItemChecked(list, "coffee", true)
  list = setPlannedQuantity(list, "eggs", 5)
  list = setDesiredUnitPrice(list, "eggs", 150)
  assert.equal(list.items[0]?.plannedQuantity, 5)
  assert.equal(list.items[0]?.purchasedQuantity, 6)
  assert.equal(list.items[0]?.desiredUnitPriceCents, 150)
  assert.equal(list.items[0]?.unitPriceCents, 125)
  assert.equal(getPurchaseTotals(completeShoppingList(startReview(list))).totalCents, 3050)
})

test("changing list quantity during shopping updates a checked item's default quantity", () => {
  const checked = setItemChecked(shoppingList(), "eggs", true)
  assert.throws(() => setPlannedQuantity(checked, "eggs", 0), /quantidade inteira/)
  const updated = setPlannedQuantity(checked, "eggs", 6)
  assert.equal(updated.items[0]?.plannedQuantity, 6)
  assert.equal(updated.items[0]?.purchasedQuantity, 6)
})

test("zero is a valid paid price and removing a check excludes a previously entered amount", () => {
  let list = startReview(setItemChecked(setItemChecked(shoppingList(), "eggs", true), "rice", true))
  list = setPurchaseDetails(list, "eggs", { quantity: 6, unitPriceCents: 0 })
  list = setPurchaseDetails(list, "rice", { quantity: 1, unitPriceCents: 699 })
  list = setItemChecked(list, "rice", false)
  assert.equal(getPurchaseTotals(completeShoppingList(list)).totalCents, 0)
})

test("a purchase needs a checked item and each checked item needs a price", () => {
  let list = startReview(shoppingList())
  assert.throws(() => completeShoppingList(list), /pelo menos um item/)

  const shopping = setItemChecked(resumeShopping(list), "eggs", true)
  assert.equal(shopping.items[0]?.checked, true)
  assert.equal(shopping.items[0]?.unitPriceCents, null)
  list = startReview(shopping)
  assert.throws(() => completeShoppingList(list), /preço de todos/)

  list = setPurchaseDetails(list, "eggs", { quantity: 1, unitPriceCents: 0 })
  assert.throws(() => completeShoppingList(setItemChecked(list, "eggs", false)), /pelo menos um item/)
  assert.equal(completeShoppingList(list).status, "completed")
})

test("planning, shopping and review enforce their entry conditions", () => {
  const list = createShoppingList("list")
  assert.throws(() => startShopping(list), /Adicione um produto/)
  assert.throws(() => resumeShopping(shoppingList()), /nesta etapa/)
  assert.throws(() => completeShoppingList(shoppingList()), /nesta etapa/)
})
