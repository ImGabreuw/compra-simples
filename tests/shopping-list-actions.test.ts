import assert from "node:assert/strict"
import { test } from "node:test"
import { createShoppingListActions } from "../src/application/shopping-list-actions.ts"
import type { SavedShoppingList, ShoppingListRepository } from "../src/application/shopping-list-repository.ts"

function setup() {
  const records = new Map<string, SavedShoppingList>()
  let id = 0
  function recordFor(listId: string) {
    const record = records.get(listId)
    assert.ok(record)
    return record
  }

  const repository: ShoppingListRepository = {
    async getAll() { return Array.from(records.values()).reverse() },
    async get(listId) { return recordFor(listId).list },
    async create(list, mode) {
      if (mode === "reuse-draft") {
        const draft = Array.from(records.values()).reverse().find(({ list }) => !list.archived && list.status !== "completed")
        if (draft) return draft.list
      }
      records.set(list.id, { list, createdAt: records.size + 1 })
      return list
    },
    async update(listId, change) {
      const record = recordFor(listId)
      const list = change(record.list)
      records.set(listId, { ...record, list })
      return list
    },
  }

  const newActions = () => createShoppingListActions(repository, () => String(++id))
  return { actions: newActions(), newActions }
}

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
    { id: undefined, name: "Ovos", plannedQuantity: 12, desiredUnitPriceCents: 125, checked: false, purchasedQuantity: null, unitPriceCents: null },
    { id: undefined, name: "Café", plannedQuantity: 1, desiredUnitPriceCents: null, checked: false, purchasedQuantity: null, unitPriceCents: null },
  ])
  assert.ok(copy.items.every(item => completed.items.every(previous => previous.id !== item.id)))
  assert.deepEqual(await newActions().open(), copy)
  assert.deepEqual(await actions.openSaved(list.id), completed)
})
