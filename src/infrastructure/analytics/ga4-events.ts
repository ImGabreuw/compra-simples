import type { InteractionEvent } from "../../application/analytics.ts"
import { shoppingEventVersion, type StoredShoppingEvent } from "../../application/shopping-events.ts"
import { getItemSubtotal, type ShoppingItem } from "../../domain/shopping-list.ts"
import { interactionEventVersion, type AnalyticsSource } from "../indexeddb/analytics-outbox.ts"

type Params = Record<string, string | number | undefined>
export type Ga4Event = { name: string; params: Params }

function amount(item: ShoppingItem, quantity: number | null, price: number | null | undefined): Params {
  return item.quantityUnit === "kg"
    ? { weight_grams: quantity ?? undefined, portion_price_cents: price ?? undefined }
    : { quantity: quantity ?? undefined, unit_price_cents: price ?? undefined }
}

function planned(item: ShoppingItem): Params {
  return {
    ...amount(item, item.plannedQuantity, item.desiredUnitPriceCents),
    quantity_source: item.plannedQuantitySource ?? "unknown",
    has_price: Number(item.desiredUnitPriceCents != null),
    checked: Number(item.checked),
  }
}

function purchased(item: ShoppingItem): Params {
  const price = item.checked ? item.unitPriceCents : null
  return {
    checked: Number(item.checked),
    ...amount(item, item.checked ? item.purchasedQuantity : null, price),
    has_price: Number(price !== null),
    price_source: price === null ? undefined : item.unitPriceSource ?? "unknown",
    subtotal_cents: getItemSubtotal(item) ?? undefined,
  }
}

function withPrefix(prefix: string, params: Params): Params {
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [prefix + key, value]))
}

function interactionParams(event: InteractionEvent): Params {
  switch (event.name) {
    case "shopping_stage_viewed": return { stage: event.screen, previous_stage: event.previousScreen }
    case "review_blocker_shown": return { stage: "review", reason: event.reason }
    case "saved_list_opened": return { list_kind: event.kind }
    case "shopping_action_failed": return { stage: event.screen, reason: event.reason }
    case "product_name_submitted": return { name_source: event.source, suggestions_available: Number(event.suggestionsAvailable) }
  }
}

function shoppingParams(event: StoredShoppingEvent): Params {
  switch (event.name) {
    case "list_created":
    case "list_duplicated":
      return { item_count: event.list.items.length }
    case "list_archived":
    case "list_restored":
      return {}
    case "list_item_added":
    case "list_item_removed":
      return { ...planned(event.item), currency: event.currency }
    case "list_item_updated":
      return { field: event.field, ...withPrefix("before_", planned(event.before)), ...planned(event.after), currency: event.currency }
    case "review_item_updated":
    case "shopping_item_marked":
    case "shopping_item_unmarked":
      return { ...withPrefix("before_", purchased(event.before)), ...purchased(event.after), currency: event.currency }
    case "item_check_location_resolved": {
      const { location } = event
      return {
        result: location.result,
        accuracy_band: location.result === "available"
          ? location.accuracy < 50 ? "under_50m" : location.accuracy < 200 ? "50_to_199m" : "200m_or_more"
          : undefined,
      }
    }
    case "purchase_completed":
      return {
        bought_count: event.list.items.length - event.unboughtCount,
        unbought_count: event.unboughtCount,
        total_cents: event.totalCents,
        currency: event.currency,
      }
  }
}

function delayBand(occurredAt: number, now: number) {
  const delay = now - occurredAt
  if (delay < 60_000) return "under_1m"
  if (delay < 3_600_000) return "1m_to_1h"
  return delay < 86_400_000 ? "1h_to_24h" : "24h_or_more"
}

function shoppingScreen(event: StoredShoppingEvent) {
  switch (event.name) {
    case "list_created":
    case "list_item_added":
    case "list_item_updated":
    case "list_item_removed":
      return "list"
    case "list_archived":
      return "history"
    case "list_duplicated":
    case "list_restored":
      return "receipt"
    default:
      return event.stage === "planning" ? "list" : event.stage
  }
}

export function projectGa4Event(
  source: AnalyticsSource, offset: number, now = Date.now(),
): { value: Ga4Event; hasNext?: boolean } | undefined {
  const base = { schema_version: source.schemaVersion, delay_band: delayBand(source.occurredAt, now) }
  if ("event" in source) {
    if (source.schemaVersion !== interactionEventVersion || offset !== 0) return
    const params = interactionParams(source.event)
    if (!params) return
    return { value: { name: source.event.name, params: { ...base, ...params } } }
  }

  if (source.schemaVersion !== shoppingEventVersion) return
  if (offset > 0) {
    if (source.name !== "purchase_completed") return
    const item = source.list.items[offset - 1]
    if (!item) return
    return {
      value: {
        name: "shopping_item_reviewed",
        params: {
          ...base,
          stage: source.stage,
          ...purchased(item),
          ...withPrefix("planned_", planned(item)),
          subtotal_cents: source.itemSubtotalsCents[item.id] ?? undefined,
          currency: source.currency,
        },
      },
      hasNext: offset < source.list.items.length,
    }
  }

  const params = shoppingParams(source)
  if (!params) return
  return {
    value: {
      name: source.name === "purchase_completed" ? "shopping_list_completed" : source.name,
      params: { ...base, stage: shoppingScreen(source), list_status: source.stage, ...params },
    },
    hasNext: source.name === "purchase_completed" && source.list.items.length > 0,
  }
}
