import assert from "node:assert/strict"
import { test } from "node:test"
import { readBackup } from "../src/application/data-transfer-schema.ts"
import { suggestProductNames } from "../src/application/product-suggestions.ts"
import { createShoppingListActions } from "../src/application/shopping-list-actions.ts"
import type { CheckLocation, ShoppingEvent } from "../src/application/shopping-events.ts"
import type { SavedShoppingList, ShoppingListRepository } from "../src/application/shopping-list-repository.ts"
import { projectGa4Event } from "../src/infrastructure/analytics/ga4-events.ts"
import { getEstimatedTotals, getPurchaseTotals } from "../src/domain/shopping-list.ts"

function setup(locate?: () => Promise<CheckLocation>) {
  const records = new Map<string, SavedShoppingList>()
  const events: ShoppingEvent[] = []
  let id = 0
  function recordFor(listId: string) {
    const record = records.get(listId)
    assert.ok(record)
    return record
  }

  const repository: ShoppingListRepository = {
    async getAll() { return Array.from(records.values()).reverse() },
    async get(listId) { return recordFor(listId).list },
    async create(list, event, mode) {
      if (mode === "reuse-draft") {
        const draft = Array.from(records.values()).reverse().find(({ list }) => !list.archived && list.status !== "completed")
        if (draft) return draft.list
      }
      records.set(list.id, { list, createdAt: records.size + 1 })
      events.push(event)
      return list
    },
    async update(listId, change) {
      const record = recordFor(listId)
      const { list, events: changes } = change(record.list)
      records.set(listId, { ...record, list })
      events.push(...changes)
      return list
    },
    async recordObservation(event) { events.push(event) },
  }

  const newActions = () => createShoppingListActions(repository, () => String(++id), locate)
  return { actions: newActions(), newActions, events }
}

test("history records effective changes and keeps the complete receipt independently of GA4", async () => {
  const { actions, events } = setup()
  const { id } = await actions.open()
  assert.equal((await actions.open()).id, id)
  assert.equal(events.length, 1)

  const added = await actions.addItem(id, "Produto com nome livre", 1, null, "default")
  const itemId = added.items[0].id
  const addedEvent = events.at(-1)
  assert.ok(addedEvent?.name === "list_item_added")
  const addedPayload = projectGa4Event({ ...addedEvent, revision: 2 }, 0)?.value.params
  assert.equal(addedPayload?.quantity_source, "default")
  assert.equal(addedPayload?.has_price, 0)
  assert.equal(addedPayload?.unit_price_cents, undefined)

  await actions.setPlannedQuantity(id, itemId, 1)
  const edited = events.at(-1)
  assert.ok(edited?.name === "list_item_updated")
  assert.equal(edited.before.plannedQuantitySource, "default")
  assert.equal(edited.after.plannedQuantitySource, "entered")
  await actions.setPlannedQuantity(id, itemId, 1)
  assert.equal(events.at(-1), edited)

  const withOtherItems = await actions.addItem(id, "Produto que ficou na lista", 2)
  const withRemoval = await actions.addItem(id, "Produto removido", 3)
  await actions.removeItem(id, withRemoval.items[2].id)
  assert.equal(events.at(-1)?.name, "list_item_removed")
  await actions.setDesiredUnitPrice(id, itemId, 0)
  await actions.startShopping(id)
  await actions.setItemChecked(id, itemId, true)
  await actions.setItemChecked(id, itemId, true)
  assert.equal(events.filter(event => event.name === "shopping_item_marked").length, 1)
  await actions.startReview(id)
  await assert.rejects(actions.complete(id, { [itemId]: { quantity: 1, unitPriceCents: null } }))
  assert.equal(events.filter(event => event.name === "review_item_updated").length, 0)
  await actions.complete(id, { [itemId]: { quantity: 1, unitPriceCents: 0, priceEntered: true } })
  const completed = events.find(event => event.name === "purchase_completed")
  assert.ok(completed)
  assert.equal(completed.list.items[0].name, "Produto com nome livre")
  assert.equal(completed.list.items[0].unitPriceSource, "entered")
  assert.equal(completed.itemSubtotalsCents[itemId], 0)
  assert.equal(completed.itemSubtotalsCents[withOtherItems.items[1].id], null)

  const stored = { ...completed, revision: 12 }
  const summary = projectGa4Event(stored, 0)
  const bought = projectGa4Event(stored, 1)
  const unbought = projectGa4Event(stored, 2)
  assert.equal(summary?.value.name, "shopping_list_completed")
  assert.equal(summary?.value.params.total_cents, 0)
  assert.equal(bought?.value.name, "shopping_item_reviewed")
  assert.equal(bought?.value.params.unit_price_cents, 0)
  assert.equal(bought?.value.params.price_source, "entered")
  assert.equal(bought?.value.params.subtotal_cents, 0)
  assert.equal(unbought?.value.params.checked, 0)
  assert.equal(unbought?.hasNext, false)
  assert.equal(projectGa4Event(stored, 3), undefined)
  assert.equal(JSON.stringify([summary, bought, unbought]).includes("Produto"), false)
})

test("removing items while shopping updates the total and keeps a valid draft and history", async () => {
  const { actions, events } = setup(() => new Promise(() => {}))
  const { id } = await actions.open()
  await actions.addItem(id, "Ovos", 6, 125)
  const [eggs, bread] = (await actions.addItem(id, "Pão", 2, 250)).items
  await actions.startShopping(id)
  await actions.setItemChecked(id, eggs.id, true)

  const remaining = await actions.removeItem(id, eggs.id)
  assert.equal(remaining.status, "shopping")
  assert.deepEqual(remaining.items, [bread])
  assert.equal(getPurchaseTotals(remaining).totalCents, 0)
  const removed = events.at(-1)
  assert.ok(removed?.name === "list_item_removed")
  assert.equal(removed.stage, "shopping")
  assert.equal(removed.item.checked, true)
  await actions.removeItem(id, eggs.id)
  assert.equal(events.at(-1), removed)

  const empty = await actions.removeItem(id, bread.id)
  assert.equal(empty.status, "planning")
  assert.deepEqual(empty.items, [])
  await assert.rejects(actions.startShopping(id), /Adicione um produto/)
  const shoppingEvents = events.map((event, index) => ({ ...event, revision: index + 1 }))
  const backup = readBackup(JSON.stringify({
    format: "compra-simples-backup", version: 1, exportedAt: "2026-11-22T12:00:00.000Z",
    shoppingLists: [{ list: empty, createdAt: 1, revision: shoppingEvents.length }],
    shoppingEvents,
  }))
  assert.equal(backup.shoppingEvents.filter(event => event.name === "list_item_removed").length, 2)
})

test("weight items use portion prices for estimates, checkout, analytics and restored receipts", async () => {
  const { actions, events } = setup()
  const { id } = await actions.open()
  const added = await actions.addItem(id, "Tomate", 750, 750, "entered", "kg")
  const itemId = added.items[0].id
  assert.equal(added.items[0].quantityUnit, "kg")
  assert.equal(getEstimatedTotals(added).totalCents, 750)
  const changed = await actions.setPlannedQuantity(id, itemId, 900)
  assert.equal(getEstimatedTotals(changed).totalCents, 750)
  await actions.startShopping(id)
  const marked = await actions.setItemChecked(id, itemId, true)
  assert.equal(marked.items[0].purchasedQuantity, 900)
  assert.equal(getPurchaseTotals(marked).totalCents, 750)
  await actions.startReview(id)
  const completed = await actions.complete(id, { [itemId]: { quantity: 800, unitPriceCents: 640, priceEntered: true } })
  assert.equal(getPurchaseTotals(completed).totalCents, 640)
  const receiptEvent = events.find(event => event.name === "purchase_completed")
  assert.ok(receiptEvent)
  const params = projectGa4Event({ ...receiptEvent, revision: 7 }, 1)?.value.params
  assert.equal(params?.weight_grams, 800)
  assert.equal(params?.portion_price_cents, 640)
  assert.equal(params?.unit_price_cents, undefined)
  const backup = readBackup(JSON.stringify({
    format: "compra-simples-backup", version: 1, exportedAt: "2026-11-22T12:00:00.000Z",
    shoppingLists: [{ list: completed, createdAt: 1, revision: 7 }],
    shoppingEvents: [{ ...receiptEvent, revision: 7 }],
  }))
  assert.equal(backup.shoppingLists[0].list.items[0].purchasedQuantity, 800)
  const copied = await actions.buyAgain(completed)
  assert.equal(copied.items[0].quantityUnit, "kg")
  assert.equal(copied.items[0].plannedQuantity, 900)
  assert.equal(getEstimatedTotals(copied).totalCents, 750)
})

test("location resolves after the check and stays associated with the original mark", async () => {
  const location = Promise.withResolvers<CheckLocation>()
  const { actions, events } = setup(() => location.promise)
  const { id } = await actions.open()
  const { items: [item] } = await actions.addItem(id, "Leite", 1)
  await actions.startShopping(id)
  await actions.setItemChecked(id, item.id, true)
  const mark = events.at(-1)
  assert.equal(mark?.name, "shopping_item_marked")
  await actions.setItemChecked(id, item.id, false)
  location.resolve({ result: "available", accuracy: 25, latitude: -23.1, longitude: -46.1 })
  await new Promise(resolve => setImmediate(resolve))

  const observed = events.at(-1)
  assert.ok(observed?.name === "item_check_location_resolved")
  assert.equal(observed.checkEventId, mark?.id)
  assert.equal(observed.itemId, item.id)
  const params = projectGa4Event({ ...observed, revision: 3 }, 0)?.value.params
  assert.equal(params?.result, "available")
  assert.equal(params?.accuracy_band, "under_50m")
  assert.equal(params?.latitude, undefined)
  assert.equal(params?.longitude, undefined)
})

test("starting another list keeps the draft and reopening it restores the review", async () => {
  const { actions, newActions } = setup()
  const first = await actions.open()
  const planned = await actions.addItem(first.id, "Ovos", 12, 125)
  const itemId = planned.items[0].id
  await actions.startShopping(first.id)
  await actions.setItemChecked(first.id, itemId, true)
  await actions.startReview(first.id)
  const reviewed = await actions.savePurchaseDetails(first.id, itemId, { quantity: 6, unitPriceCents: 110 })

  const second = await actions.newList()
  assert.notEqual(first.id, second.id)
  assert.deepEqual((await actions.listSaved()).map(({ list }) => list), [second, reviewed])
  assert.deepEqual(await newActions().open(), second)
  assert.deepEqual(await actions.openSaved(first.id), reviewed)
  assert.deepEqual(await newActions().open(), second)
})

test("startup skips newer completed and archived lists and creates a draft only when needed", async () => {
  const { actions, newActions } = setup()
  const draft = await actions.open()
  const next = await actions.newList()
  const planned = await actions.addItem(next.id, "Pão", 1, 400)
  await actions.startShopping(next.id)
  await actions.setItemChecked(next.id, planned.items[0].id, true)
  await actions.startReview(next.id)
  await actions.complete(next.id, {})
  const newest = await actions.newList()
  await actions.archive(newest.id)

  assert.deepEqual(await newActions().open(), draft)
  await actions.archive(draft.id)
  const [firstOpen, secondOpen] = await Promise.all([newActions().open(), newActions().open()])
  assert.equal(firstOpen.status, "planning")
  assert.deepEqual(firstOpen, secondOpen)
  assert.equal((await actions.listSaved()).length, 4)
})

test("archiving retains a draft and restoring it resumes the same stage", async () => {
  const { actions } = setup()
  const draft = await actions.open()
  const planned = await actions.addItem(draft.id, "Leite", 2)
  const itemId = planned.items[0].id
  await actions.startShopping(draft.id)
  const shopping = await actions.setItemChecked(draft.id, itemId, true)
  const current = await actions.newList()

  const archived = await actions.archive(draft.id)
  assert.deepEqual(archived, { ...shopping, archived: true })
  assert.deepEqual(await actions.open(), current)
  await assert.rejects(actions.setItemChecked(draft.id, itemId, false), /Restaure a lista/)
  assert.deepEqual(await actions.openSaved(draft.id), archived)
  assert.deepEqual(await actions.restore(draft.id), { ...shopping, archived: false })
  assert.equal((await actions.setItemChecked(draft.id, itemId, false)).items[0].checked, false)
})

test("a completed list stays available alongside drafts", async () => {
  const { actions } = setup()
  const list = await actions.open()
  const planned = await actions.addItem(list.id, "Pão", 1, 500)
  const itemId = planned.items[0].id
  await actions.startShopping(list.id)
  await actions.setItemChecked(list.id, itemId, true)
  await actions.startReview(list.id)
  const completed = await actions.complete(list.id, {})
  await actions.newList()

  assert.deepEqual(await actions.openSaved(list.id), completed)
  assert.equal(completed.status, "completed")
  assert.ok(Number.isFinite(completed.completedAt))
  await assert.rejects(actions.archive(list.id), /já foi concluída/)
})

test("buying again opens a new editable list with the original plan", async () => {
  const { actions, newActions } = setup()
  const list = await actions.open()
  await assert.rejects(actions.buyAgain(list), /nesta etapa/)
  const planned = await actions.addItem(list.id, "Ovos", 12, 125)
  const itemId = planned.items[0].id
  await actions.addItem(list.id, "Café", 1)
  await actions.startShopping(list.id)
  await actions.setItemChecked(list.id, itemId, true)
  await actions.startReview(list.id)
  const completed = await actions.complete(list.id, { [itemId]: { quantity: 6, unitPriceCents: 100 } })

  const copy = await actions.buyAgain(completed)
  assert.notEqual(copy.id, completed.id)
  assert.equal(copy.status, "planning")
  assert.equal(copy.completedAt, undefined)
  assert.deepEqual(copy.items.map(item => ({ ...item, id: undefined })), [
    { id: undefined, name: "Ovos", plannedQuantity: 12, plannedQuantitySource: "copied", desiredUnitPriceCents: 125, checked: false, purchasedQuantity: null, unitPriceCents: null },
    { id: undefined, name: "Café", plannedQuantity: 1, plannedQuantitySource: "copied", desiredUnitPriceCents: null, checked: false, purchasedQuantity: null, unitPriceCents: null },
  ])
  assert.ok(copy.items.every(item => completed.items.every(previous => previous.id !== item.id)))
  assert.deepEqual(await newActions().open(), copy)
  assert.deepEqual(await actions.openSaved(list.id), completed)
})

test("suggestions refresh after checkout and adding a suggested name leaves the old purchase intact", async () => {
  const { actions, events } = setup()
  const { id } = await actions.open()
  const { items: [bread] } = await actions.addItem(id, "Pão francês", 1, 210)
  await actions.addItem(id, "Pão de queijo", 1, 350)
  assert.deepEqual(suggestProductNames(await actions.loadProductSuggestions(), "pao").map(item => item.name), ["Pão francês"])
  await actions.startShopping(id)
  await actions.setItemChecked(id, bread.id, true)
  await actions.startReview(id)
  await actions.complete(id, {})

  const [suggestion] = suggestProductNames(await actions.loadProductSuggestions(), "pao")
  assert.equal(suggestion?.name, "Pão francês")
  assert.deepEqual(suggestProductNames(await actions.loadProductSuggestions(), "queijo").map(item => item.name), ["Queijo"])
  const draft = await actions.newList()
  const added = await actions.addItem(draft.id, suggestion.name, 500, 450, "entered", "kg")
  assert.equal(added.items[0].name, "Pão francês")
  assert.equal(added.items[0].quantityUnit, "kg")
  assert.equal(added.items[0].plannedQuantity, 500)
  assert.equal(added.items[0].desiredUnitPriceCents, 450)
  const addedEvent = events.at(-1)
  assert.ok(addedEvent?.name === "list_item_added")
  assert.equal(addedEvent.item.name, "Pão francês")
  const completed = await actions.openSaved(id)
  assert.equal(completed.items[0].plannedQuantity, 1)
  assert.equal(completed.items[0].unitPriceCents, 210)
})
