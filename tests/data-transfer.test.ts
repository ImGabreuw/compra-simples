import assert from "node:assert/strict"
import { test } from "node:test"
import { mergeBackup } from "../src/application/data-backup.ts"
import { listTransferExample } from "../src/application/data-transfer-actions.ts"
import { readBackup, readPortableList, type DataBackup } from "../src/application/data-transfer-schema.ts"
import { checkTransferSize, transferLimits } from "../src/application/transfer-json.ts"
import { addPlannedItem, completeShoppingList, createShoppingList, setItemChecked, setPurchaseDetails,
  startReview, startShopping } from "../src/domain/shopping-list.ts"

const priceZero = addPlannedItem(createShoppingList("list"), "item", "Café", 2, 0)
const marked = setItemChecked(startShopping(priceZero), "item", true)
const review = startReview(marked)
const receipt = { ...completeShoppingList(setPurchaseDetails(review, "item", {
  quantity: 2, unitPriceCents: 0, priceEntered: true,
})), completedAt: 120 }

function backup(): DataBackup {
  const event = { listId: "list", occurredAt: 110, currency: "BRL", schemaVersion: 1 } as const
  return {
    format: "compra-simples-backup", version: 1, exportedAt: "2026-11-20T18:00:00.000Z",
    shoppingLists: [{ createdAt: 100, revision: 5, list: receipt }],
    shoppingEvents: [
      { ...event, id: "mark", revision: 3, stage: "shopping", name: "shopping_item_marked",
        before: priceZero.items[0], after: marked.items[0] },
      { ...event, id: "location", revision: 3, stage: "shopping", name: "item_check_location_resolved",
        checkEventId: "mark", itemId: "item", observedAt: 150,
        location: { result: "available", latitude: -23.55, longitude: -46.63, accuracy: 40 } },
      { ...event, id: "complete", revision: 5, stage: "review", name: "purchase_completed",
        list: receipt, totalCents: 0, unboughtCount: 0, itemSubtotalsCents: { item: 0 } },
    ],
  }
}

test("portable list accepts omissions and zero while preserving accents, order, and repeated names", () => {
  assert.deepEqual(readPortableList(JSON.stringify(listTransferExample)), listTransferExample)
  const list = readPortableList(JSON.stringify({ ...listTransferExample, items: [
    { name: "  Café  ", desiredUnitPriceCents: 0 }, { name: "Café", quantity: 1 }, { name: "Chá", desiredUnitPriceCents: null },
  ] }))
  assert.deepEqual(list.items, [
    { name: "Café", desiredUnitPriceCents: 0 }, { name: "Café", quantity: 1 }, { name: "Chá", desiredUnitPriceCents: null },
  ])
})

test("portable list accepts measured items and rejects mixing weight with counted units", () => {
  const weighed = { name: "Tomate", weightGrams: 750, desiredTotalPriceCents: 750 }
  const source = { ...listTransferExample, items: [weighed] }
  assert.deepEqual(readPortableList(JSON.stringify(source)).items, [weighed])
  assert.throws(() => readPortableList(JSON.stringify({ ...source, items: [{ ...weighed, quantity: 3 }] })), /quantity/)
  assert.throws(() => readPortableList(JSON.stringify({ ...source, items: [{ ...weighed, weightGrams: 0.75 }] })), /weightGrams/)
})

test("portable list rejects ambiguous input and amounts before interpreting them as integers", () => {
  const wrap = (row: string) => '{"format":"compra-simples-list","version":1,"items":[' + row + ']}'
  for (const quantity of ["0", "-1", "1.5", "1.0", "1e0", "9007199254740991.1", "9007199254740992", "null", "true", '"1"']) {
    assert.throws(() => readPortableList(wrap('{"name":"Ovos","quantity":' + quantity + '}')), /items\[0\]\.quantity/)
  }
  assert.throws(() => readPortableList(wrap('{"name":"Ovos","name":"Arroz"}')), /campo repetido/)
  assert.throws(() => readPortableList(wrap('{"name":"Ovos","\\u006eame":"Arroz"}')), /campo repetido/)
  assert.throws(() => readPortableList(wrap('{"name":"Ovos","checked":false}')), /campo desconhecido/)
  assert.throws(() => readPortableList(wrap('{"name":"A","__proto__":{}}')), /campo desconhecido/)
  assert.throws(() => readPortableList(wrap('{"name":" ","quantity":1}')), /name/)
  assert.throws(() => readPortableList(wrap('{"name":"Dois\\nnomes"}')), /linha/)
  assert.throws(() => readPortableList(wrap('{"name":"Ovos","quantity":2,"desiredUnitPriceCents":9007199254740991}')), /estimativa/)
  assert.throws(() => readPortableList(wrap('{"name":"Ovos"}') + " {}"), /depois/)
  assert.throws(() => readPortableList(JSON.stringify(backup())), /Backup dos dados/)
  assert.throws(() => checkTransferSize("list", transferLimits.list + 1), /excede/)
  assert.throws(() => readPortableList(JSON.stringify({ ...listTransferExample, items: Array(1001).fill({ name: "Café" }) })), /1.000 produtos/)
})

test("backup round trips a completed purchase, an older draft and a late location observation", () => {
  const source = backup()
  source.shoppingLists.push({ createdAt: 10, revision: 0, list: createShoppingList("legacy") })
  const decoded = readBackup(JSON.stringify(source))
  assert.equal(decoded.shoppingLists[0].list.completedAt, 120)
  assert.equal(decoded.shoppingEvents.length, 3)
  assert.deepEqual(readBackup(JSON.stringify(decoded)), decoded)
  assert.deepEqual(mergeBackup(decoded, decoded).summary, {
    newLists: 0, identicalLists: 2, newEvents: 0, conflicts: 0,
  })
})

test("backup rejects invalid states, schema versions, relationships and totals", () => {
  const cases: Array<[string, (source: DataBackup) => void]> = [
    ["archived|concluída", source => { source.shoppingLists[0].list.archived = true }],
    ["status", source => { source.shoppingLists[0].list.items[0].unitPriceCents = null; delete source.shoppingLists[0].list.items[0].unitPriceSource }],
    ["listId", source => { source.shoppingLists = [] }],
    ["latitude", source => {
      const event = source.shoppingEvents[1]
      if (event.name === "item_check_location_resolved" && event.location.result === "available") event.location.latitude = 91
    }],
    ["checkEventId", source => { source.shoppingEvents.splice(0, 1) }],
    ["repetido", source => { source.shoppingEvents.push(source.shoppingEvents[0]) }],
    ["totais", source => {
      const event = source.shoppingEvents[2]
      if (event.name === "purchase_completed") event.totalCents = 1
    }],
    ["subtotal", source => {
      const event = source.shoppingEvents[2]
      if (event.name === "purchase_completed") event.itemSubtotalsCents.item = 1
    }],
    ["schemaVersion", source => { Reflect.set(source.shoppingEvents[0], "schemaVersion", 2) }],
  ]
  for (const [message, edit] of cases) {
    const source = structuredClone(backup())
    edit(source)
    assert.throws(() => readBackup(JSON.stringify(source)), new RegExp(message))
  }
  assert.throws(() => readBackup(JSON.stringify({ ...backup(), exportedAt: "2026-02-30T12:00:00.000Z" })), /data UTC/)
  assert.throws(() => readBackup(JSON.stringify(listTransferExample)), /Importar lista/)
})

test("merge detects divergent copies with the same list ID and rejects duplicate completion in the union", () => {
  const current = readBackup(JSON.stringify(backup()))
  const changed = structuredClone(current)
  changed.shoppingLists[0].createdAt++
  assert.equal(mergeBackup(current, changed).summary.conflicts, 1)
  const duplicate = structuredClone(current)
  duplicate.shoppingEvents[2].id = "another-completion"
  assert.equal(mergeBackup(current, duplicate).summary.conflicts, 1)
})
