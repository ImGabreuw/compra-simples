import assert from "node:assert/strict"
import { test } from "node:test"
import {
  addPlannedItem, addReceiptItem, completeShoppingList, createShoppingList,
  getItemSubtotal, getPurchaseTotals, setItemChecked, setPlannedQuantity,
  setPurchaseDetails, startReview, startShopping,
} from "../src/domain/shopping-list.ts"

test("a planned item starts at one unit and trims its name", () => {
  const list = addPlannedItem(createShoppingList("list"), "eggs", "  Ovos  ")
  assert.equal(list.items[0]?.name, "Ovos")
  assert.equal(list.items[0]?.plannedQuantity, 1)
  assert.throws(() => addPlannedItem(list, "invalid", "  "), /nome/)
  for (const quantity of [0, -2, 0.5, NaN]) {
    assert.throws(() => setPlannedQuantity(list, "eggs", quantity), /quantidade inteira/)
  }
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

test("review records only checked purchases, with exact subtotals and standalone extras", () => {
  let list = startReview(setItemChecked(shoppingList(), "eggs", true))
  list = setPurchaseDetails(list, "eggs", { quantity: 6, unitPriceCents: 125 })
  list = addReceiptItem(list, "milk", "Leite")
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

test("zero is a valid paid price and removing a check excludes a previously entered amount", () => {
  let list = startReview(setItemChecked(setItemChecked(shoppingList(), "eggs", true), "rice", true))
  list = setPurchaseDetails(list, "eggs", { quantity: 6, unitPriceCents: 0 })
  list = setPurchaseDetails(list, "rice", { quantity: 1, unitPriceCents: 699 })
  list = setItemChecked(list, "rice", false)
  assert.equal(getPurchaseTotals(completeShoppingList(list)).totalCents, 0)
})

test("planning, shopping and review enforce their entry conditions", () => {
  const list = createShoppingList("list")
  assert.throws(() => startShopping(list), /Adicione um produto/)
  assert.throws(() => addReceiptItem(shoppingList(), "milk", "Leite"), /nesta etapa/)
  assert.throws(() => completeShoppingList(shoppingList()), /nesta etapa/)
})
