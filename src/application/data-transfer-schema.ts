import type { ShoppingItem, ShoppingList } from "../domain/shopping-list.ts"
import {
  getEstimatedTotals, getItemSubtotal, getPurchaseTotals, setDesiredUnitPrice, setItemChecked, setPlannedQuantity, setPurchaseDetails,
} from "../domain/shopping-list.ts"
import type { CheckLocation, StoredShoppingEvent } from "./shopping-events.ts"
import { DecimalToken, invalid, parseTransfer } from "./transfer-json.ts"

export type PortableItem =
  | { name: string; quantity?: number; desiredUnitPriceCents?: number | null; weightGrams?: never }
  | { name: string; weightGrams: number; desiredTotalPriceCents?: number | null }
export type PortableList = { format: "compra-simples-list"; version: 1; items: PortableItem[] }
export type BackupList = { createdAt: number; revision: number; list: ShoppingList }
export type BackupData = { shoppingLists: BackupList[]; shoppingEvents: StoredShoppingEvent[] }
export type DataBackup = BackupData & { format: "compra-simples-backup"; version: 1; exportedAt: string }

const stages = ["planning", "shopping", "review", "completed"] as const
const draftStages = ["planning", "shopping", "review"] as const
const controls = /[\p{Cc}\u2028\u2029]/u
const maxInteger = Number.MAX_SAFE_INTEGER
const maxDate = 8_640_000_000_000_000
export const portableListMaxItems = 1_000

function fields(value: unknown, path: string, required: readonly string[], optional: readonly string[] = []) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value instanceof DecimalToken) {
    invalid(path, "esperado um objeto")
  }
  const record = value as Record<string, unknown>
  for (const key of required) {
    if (!Object.hasOwn(record, key)) invalid(path + "." + key, "campo obrigatório")
  }
  for (const key of Object.keys(record)) {
    if (!required.includes(key) && !optional.includes(key)) invalid(path + "." + key, "campo desconhecido")
  }
  return record
}

function array<T>(value: unknown, path: string, decode: (value: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) invalid(path, "esperada uma lista")
  return value.map((entry, index) => decode(entry, `${path}[${index}]`))
}

function choice<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (!options.includes(value as T)) invalid(path, "valor não permitido")
  return value as T
}

function integer(value: unknown, path: string, min = 0, max = maxInteger): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    invalid(path, `use um inteiro de ${min} a ${max}`)
  }
  return value
}

function nullableInteger(value: unknown, path: string, min = 0): number | null {
  return value === null ? null : integer(value, path, min)
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) invalid(path, "texto obrigatório")
  return value
}

function id(value: unknown, path: string): string {
  const result = text(value, path)
  if (result !== result.trim() || controls.test(result)) invalid(path, "identificador inválido")
  return result
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") invalid(path, "esperado true ou false")
  return value
}

function verifyUnique<T>(records: readonly T[], path: string, identify: (value: T) => string) {
  const ids = new Set<string>()
  for (const [index, record] of records.entries()) {
    const id = identify(record)
    if (ids.has(id)) invalid(`${path}[${index}]`, "identificador repetido")
    ids.add(id)
  }
}

export function readPortableList(source: string): PortableList {
  const parsed = parseTransfer("list", source)
  if (parsed && typeof parsed === "object" && "format" in parsed && parsed.format === "compra-simples-backup") {
    invalid("format", "este arquivo é um backup. Abra Backup dos dados para importá-lo.")
  }
  const root = fields(parsed, "$", ["format", "version", "items"])
  if (root.format !== "compra-simples-list") invalid("format", "selecione um arquivo de lista avulsa")
  if (root.version !== 1) invalid("version", "versão de lista incompatível")
  if (Array.isArray(root.items) && root.items.length > portableListMaxItems) invalid("items", "limite de 1.000 produtos")
  const items = array(root.items, "items", (value, path): PortableItem => {
    const weighted = value !== null && typeof value === "object" && "weightGrams" in value
    const row = weighted
      ? fields(value, path, ["name", "weightGrams"], ["desiredTotalPriceCents"])
      : fields(value, path, ["name"], ["quantity", "desiredUnitPriceCents"])
    const name = text(row.name, path + ".name").trim()
    if (controls.test(row.name as string)) invalid(path + ".name", "use uma única linha")
    if (weighted) {
      return {
        name,
        weightGrams: integer(row.weightGrams, path + ".weightGrams", 1),
        ...(row.desiredTotalPriceCents !== undefined && {
          desiredTotalPriceCents: nullableInteger(row.desiredTotalPriceCents, path + ".desiredTotalPriceCents"),
        }),
      }
    }
    return {
      name,
      ...(row.quantity !== undefined && { quantity: integer(row.quantity, path + ".quantity", 1) }),
      ...(row.desiredUnitPriceCents !== undefined && {
        desiredUnitPriceCents: nullableInteger(row.desiredUnitPriceCents, path + ".desiredUnitPriceCents"),
      }),
    }
  })
  if (!items.length) invalid("items", "inclua ao menos um produto")
  let total = 0
  for (const [index, item] of items.entries()) {
    const weighted = item.weightGrams !== undefined
    total += weighted ? item.desiredTotalPriceCents ?? 0 : (item.quantity ?? 1) * (item.desiredUnitPriceCents ?? 0)
    if (!Number.isSafeInteger(total)) {
      const priceField = weighted ? "desiredTotalPriceCents" : "desiredUnitPriceCents"
      invalid(`items[${index}].${priceField}`, "estimativa acima do limite")
    }
  }
  return { format: "compra-simples-list", version: 1, items }
}

function readItem(value: unknown, path: string): ShoppingItem {
  const row = fields(value, path, ["id", "name", "plannedQuantity", "checked", "purchasedQuantity", "unitPriceCents"],
    ["desiredUnitPriceCents", "plannedQuantitySource", "unitPriceSource", "quantityUnit"])
  const item: ShoppingItem = {
    id: id(row.id, path + ".id"),
    name: text(row.name, path + ".name"),
    plannedQuantity: nullableInteger(row.plannedQuantity, path + ".plannedQuantity", 1),
    desiredUnitPriceCents: nullableInteger(row.desiredUnitPriceCents ?? null, path + ".desiredUnitPriceCents"),
    checked: boolean(row.checked, path + ".checked"),
    purchasedQuantity: nullableInteger(row.purchasedQuantity, path + ".purchasedQuantity", 1),
    unitPriceCents: nullableInteger(row.unitPriceCents, path + ".unitPriceCents"),
  }
  if (row.quantityUnit !== undefined) {
    if (row.quantityUnit !== "kg") invalid(path + ".quantityUnit", "unidade inválida")
    item.quantityUnit = "kg"
    if (item.plannedQuantity === null) invalid(path + ".plannedQuantity", "informe o peso em gramas")
  }
  if (row.plannedQuantitySource !== undefined) {
    item.plannedQuantitySource = choice(row.plannedQuantitySource, path + ".plannedQuantitySource", ["default", "entered", "copied"] as const)
    if (item.plannedQuantity === null
      || (item.plannedQuantitySource === "default" && (item.quantityUnit === "kg" || item.plannedQuantity !== 1))) {
      invalid(path + ".plannedQuantitySource", "origem incompatível com a quantidade")
    }
  }
  if (row.unitPriceSource !== undefined) {
    item.unitPriceSource = choice(row.unitPriceSource, path + ".unitPriceSource", ["reference", "entered"] as const)
    if (item.unitPriceCents === null) invalid(path + ".unitPriceSource", "origem exige um preço")
  }
  if (item.checked && item.purchasedQuantity === null) invalid(path + ".purchasedQuantity", "item marcado precisa de quantidade")
  return item
}

function readList(value: unknown, path: string): ShoppingList {
  const row = fields(value, path, ["id", "status", "items"], ["archived", "completedAt"])
  const list: ShoppingList = {
    id: id(row.id, path + ".id"),
    status: choice(row.status, path + ".status", stages),
    archived: row.archived === undefined ? false : boolean(row.archived, path + ".archived"),
    items: array(row.items, path + ".items", readItem),
  }
  verifyUnique(list.items, path + ".items", item => item.id)
  if (row.completedAt !== undefined) {
    list.completedAt = integer(row.completedAt, path + ".completedAt", 0, maxDate)
    if (list.status !== "completed") invalid(path + ".completedAt", "data de conclusão exige compra concluída")
  }
  if (list.status === "completed") {
    if (list.archived || !list.items.some(item => item.checked)
      || list.items.some(item => item.checked && item.unitPriceCents === null)) {
      invalid(path + ".status", "compra concluída exige ao menos um item marcado e todos com preço")
    }
  } else if (list.status === "planning") {
    if (list.items.some(item => item.checked || item.purchasedQuantity !== null || item.unitPriceCents !== null)) {
      invalid(path + ".items", "lista em planejamento contém dados de compra")
    }
  } else if (!list.items.length) {
    invalid(path + ".items", "a compra precisa ter itens")
  }
  try {
    getEstimatedTotals(list)
    getPurchaseTotals(list)
  } catch {
    invalid(path + ".items", "total acima do limite")
  }
  return list
}

function readBackupList(value: unknown, path: string): BackupList {
  const row = fields(value, path, ["createdAt", "revision", "list"])
  return {
    createdAt: integer(row.createdAt, path + ".createdAt", 0, maxDate - 1),
    revision: integer(row.revision, path + ".revision", 0, maxInteger - 1),
    list: readList(row.list, path + ".list"),
  }
}

function real(value: unknown, path: string, min: number, max: number) {
  const n = value instanceof DecimalToken ? Number(value.source) : value
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) invalid(path, "medida fora do limite")
  return n
}

function readLocation(value: unknown, path: string): CheckLocation {
  const row = fields(value, path, ["result"], ["latitude", "longitude", "accuracy"])
  const result = choice(row.result, path + ".result", ["available", "unsupported", "denied", "unavailable", "timeout"])
  if (result === "available") {
    return {
      result,
      latitude: real(row.latitude, path + ".latitude", -90, 90),
      longitude: real(row.longitude, path + ".longitude", -180, 180),
      accuracy: real(row.accuracy, path + ".accuracy", 0, Infinity),
    }
  }
  fields(value, path, ["result"])
  return { result }
}

const eventFields = ["id", "listId", "occurredAt", "currency", "schemaVersion", "stage", "revision", "name"]
const eventNames = [
  "list_created", "list_duplicated", "list_archived", "list_restored", "list_item_added", "list_item_removed",
  "list_item_updated", "shopping_item_marked", "shopping_item_unmarked", "review_item_updated",
  "purchase_completed", "item_check_location_resolved",
] as const

// Decoders construct records in a fixed field order. IndexedDB objects are
// normalized before comparison so optional legacy fields compare by value.
export function sameRecord(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function readEvent(value: unknown, path: string): StoredShoppingEvent {
  const input = value as Record<string, unknown> | null
  const name = choice(input?.name, path + ".name", eventNames)
  const row = (keys: string[] = []) => fields(value, path, [...eventFields, ...keys])
  function base(data: Record<string, unknown>, allowed: readonly ShoppingList["status"][]) {
    if (data.schemaVersion !== 1) invalid(path + ".schemaVersion", "versão de evento incompatível")
    if (data.currency !== "BRL") invalid(path + ".currency", "moeda precisa ser BRL")
    return {
      id: id(data.id, path + ".id"),
      listId: id(data.listId, path + ".listId"),
      occurredAt: integer(data.occurredAt, path + ".occurredAt", 0, maxDate),
      currency: "BRL" as const,
      schemaVersion: 1 as const,
      stage: choice(data.stage, path + ".stage", allowed),
      revision: integer(data.revision, path + ".revision", 1, maxInteger - 1),
    }
  }
  function snapshots(data: Record<string, unknown>) {
    const before = readItem(data.before, path + ".before")
    const after = readItem(data.after, path + ".after")
    if (before.id !== after.id || before.name !== after.name) invalid(path + ".after", "identidade do item mudou")
    return { before, after }
  }
  function verifyChange(
    stage: ShoppingList["status"],
    before: ShoppingItem,
    after: ShoppingItem,
    change: (list: ShoppingList) => ShoppingList,
  ) {
    let expected: ShoppingItem
    try {
      expected = change({ id: "", status: stage, items: [before] }).items[0]
    } catch {
      invalid(path + ".after", "alteração incompatível com o estado")
    }
    if (sameRecord(before, after) || !sameRecord(readItem(expected, path + ".after"), after)) {
      invalid(path + ".after", "alteração incompatível com o evento")
    }
  }

  switch (name) {
    case "list_created":
    case "list_duplicated": {
      const data = row(["list"])
      const common = base(data, ["planning"])
      const list = readList(data.list, path + ".list")
      if (list.status !== "planning" || list.archived || list.id !== common.listId || common.revision !== 1) {
        invalid(path + ".list", "criação precisa de um rascunho da mesma lista na revisão 1")
      }
      return { ...common, name, list }
    }
    case "list_archived":
    case "list_restored":
      return { ...base(row(), draftStages), name }
    case "list_item_added":
    case "list_item_removed": {
      const data = row(["item"])
      return {
        ...base(data, ["planning", "shopping"]),
        name,
        item: readItem(data.item, path + ".item"),
      }
    }
    case "list_item_updated": {
      const data = row(["field", "before", "after"])
      const common = base(data, ["planning", "shopping"])
      const { before, after } = snapshots(data)
      const field = choice(data.field, path + ".field", ["price", "quantity"])
      if (field === "price") {
        verifyChange(common.stage, before, after, list => setDesiredUnitPrice(list, before.id, after.desiredUnitPriceCents ?? null))
      } else {
        const quantity = integer(after.plannedQuantity, path + ".after.plannedQuantity", 1)
        verifyChange(common.stage, before, after, list => setPlannedQuantity(list, before.id, quantity))
      }
      return { ...common, name, field, before, after }
    }
    case "shopping_item_marked":
    case "shopping_item_unmarked": {
      const data = row(["before", "after"])
      const common = base(data, ["shopping", "review"])
      const { before, after } = snapshots(data)
      const marking = name === "shopping_item_marked"
      if (before.checked === marking || after.checked !== marking) invalid(path + ".after.checked", "marcação incompatível")
      verifyChange(common.stage, before, after, list => setItemChecked(list, before.id, marking))
      return { ...common, name, before, after }
    }
    case "review_item_updated": {
      const data = row(["before", "after"])
      const common = base(data, ["review"])
      const { before, after } = snapshots(data)
      const quantity = integer(after.purchasedQuantity, path + ".after.purchasedQuantity", 1)
      verifyChange(common.stage, before, after, list => setPurchaseDetails(list, before.id, {
        quantity, unitPriceCents: after.unitPriceCents, priceEntered: after.unitPriceSource === "entered",
      }))
      return { ...common, name, before, after }
    }
    case "purchase_completed": {
      const data = row(["list", "totalCents", "unboughtCount", "itemSubtotalsCents"])
      const common = base(data, ["review"])
      const list = readList(data.list, path + ".list")
      if (list.id !== common.listId || list.status !== "completed") invalid(path + ".list", "snapshot de conclusão inválido")
      const totalCents = integer(data.totalCents, path + ".totalCents")
      const unboughtCount = integer(data.unboughtCount, path + ".unboughtCount")
      const totals = getPurchaseTotals(list)
      if (totalCents !== totals.totalCents || unboughtCount !== totals.unboughtCount) invalid(path, "totais da compra divergentes")
      const subtotals = fields(data.itemSubtotalsCents, path + ".itemSubtotalsCents", list.items.map(item => item.id))
      const itemSubtotalsCents = Object.fromEntries(list.items.map(item => {
        const subtotal = nullableInteger(subtotals[item.id], path + ".itemSubtotalsCents." + item.id)
        const expected = getItemSubtotal(item)
        if (subtotal !== expected) invalid(path + ".itemSubtotalsCents." + item.id, "subtotal divergente")
        return [item.id, subtotal]
      }))
      return { ...common, name, list, totalCents, unboughtCount, itemSubtotalsCents }
    }
    case "item_check_location_resolved": {
      const data = row(["checkEventId", "itemId", "observedAt", "location"])
      return {
        ...base(data, ["shopping"]), name,
        checkEventId: id(data.checkEventId, path + ".checkEventId"),
        itemId: id(data.itemId, path + ".itemId"),
        observedAt: integer(data.observedAt, path + ".observedAt", 0, maxDate),
        location: readLocation(data.location, path + ".location"),
      }
    }
  }
}

export function validateBackupData(data: BackupData): BackupData {
  const shoppingLists = array(data.shoppingLists, "shoppingLists", readBackupList)
  const shoppingEvents = array(data.shoppingEvents, "shoppingEvents", readEvent)
  verifyUnique(shoppingLists, "shoppingLists", row => row.list.id)
  verifyUnique(shoppingEvents, "shoppingEvents", row => row.id)
  const lists = new Map(shoppingLists.map(row => [row.list.id, row]))
  const events = new Map(shoppingEvents.map(row => [row.id, row]))
  const created = new Set<string>()
  const completed = new Set<string>()
  for (const [index, event] of shoppingEvents.entries()) {
    const path = `shoppingEvents[${index}]`
    const record = lists.get(event.listId)
    if (!record) invalid(path + ".listId", "lista ausente no backup")
    if (event.revision > record.revision) invalid(path + ".revision", "revisão posterior à lista")
    if (event.name === "list_created" || event.name === "list_duplicated") {
      if (created.has(event.listId)) invalid(path, "mais de uma criação da mesma lista")
      created.add(event.listId)
    }
    if (event.name === "purchase_completed") {
      if (completed.has(event.listId) || record.revision !== event.revision || !sameRecord(record.list, event.list)) {
        invalid(path + ".list", "conclusão divergente da lista restaurada")
      }
      completed.add(event.listId)
    }
    if (event.name === "item_check_location_resolved") {
      const check = events.get(event.checkEventId)
      if (check?.name !== "shopping_item_marked" || check.stage !== "shopping"
        || check.listId !== event.listId || check.after.id !== event.itemId || check.revision !== event.revision) {
        invalid(path + ".checkEventId", "marcação de origem inválida")
      }
    }
  }
  return { shoppingLists, shoppingEvents }
}

export function readBackup(source: string): DataBackup {
  const parsed = parseTransfer("backup", source)
  if (parsed && typeof parsed === "object" && "format" in parsed && parsed.format === "compra-simples-list") {
    invalid("format", "este arquivo contém uma lista avulsa. Use Importar lista.")
  }
  const root = fields(parsed, "$", ["format", "version", "exportedAt", "shoppingLists", "shoppingEvents"])
  if (root.format !== "compra-simples-backup") invalid("format", "selecione um arquivo de backup completo")
  if (root.version !== 1) invalid("version", "versão de backup incompatível")
  const exportedAt = text(root.exportedAt, "exportedAt")
  const millis = Date.parse(exportedAt)
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(exportedAt)
    || !Number.isFinite(millis) || new Date(millis).toISOString() !== exportedAt) {
    invalid("exportedAt", "data UTC inválida")
  }
  if (!Array.isArray(root.shoppingLists) || !Array.isArray(root.shoppingEvents)) invalid("$", "listas e eventos precisam ser arrays")
  const data = validateBackupData({ shoppingLists: root.shoppingLists, shoppingEvents: root.shoppingEvents })
  return { format: "compra-simples-backup", version: 1, exportedAt, ...data }
}
