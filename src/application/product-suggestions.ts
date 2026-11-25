import { productNameKey, productSearchKey } from "../domain/product-name.ts"
import type { SavedShoppingList } from "./shopping-list-repository.ts"

export type ProductSuggestion = { key: string; name: string }
type PurchasedName = ProductSuggestion & { purchaseCount: number; lastPurchasedAt: number }
type IndexedName = PurchasedName & { searchKey: string; wordStarts: readonly number[] }
export type ProductSuggestionIndex = readonly IndexedName[]

const portuguese = new Intl.Collator("pt-BR")
const maxSuggestions = 5

export function buildProductSuggestionIndex(records: readonly SavedShoppingList[]): ProductSuggestionIndex {
  const names = new Map<string, PurchasedName>()

  for (const { list, createdAt } of records) {
    if (list.status !== "completed") continue
    const purchasedAt = list.completedAt ?? createdAt
    const alreadyCounted = new Set<string>()

    for (const item of list.items) {
      if (!item.checked) continue
      const key = productNameKey(item.name)
      const previous = names.get(key)
      const useThisName = !previous || purchasedAt > previous.lastPurchasedAt
        || (purchasedAt === previous.lastPurchasedAt && item.name < previous.name)
      names.set(key, {
        key,
        name: useThisName ? item.name : previous.name,
        purchaseCount: (previous?.purchaseCount ?? 0) + Number(!alreadyCounted.has(key)),
        lastPurchasedAt: useThisName ? purchasedAt : previous.lastPurchasedAt,
      })
      alreadyCounted.add(key)
    }
  }

  return Array.from(names.values())
    .sort((a, b) => {
      const order = b.purchaseCount - a.purchaseCount || b.lastPurchasedAt - a.lastPurchasedAt || portuguese.compare(a.name, b.name)
      if (order !== 0 || a.key === b.key) return order
      return a.key < b.key ? -1 : 1
    })
    .map(entry => {
      const searchKey = productSearchKey(entry.name)
      const wordStarts = Array.from(searchKey.matchAll(/[^\p{L}\p{N}](?=[\p{L}\p{N}])/gu), match => match.index + match[0].length)
      return { ...entry, searchKey, wordStarts }
    })
}

export function suggestProductNames(index: ProductSuggestionIndex, query: string): readonly ProductSuggestion[] {
  const search = productSearchKey(query)
  if ([...search].length < 2) return []
  const nameKey = productNameKey(query)
  const matches: ProductSuggestion[][] = [[], [], [], []]

  for (const { key, name, searchKey, wordStarts } of index) {
    let rank: number
    if (searchKey === search) rank = key === nameKey ? 0 : 1
    else if (searchKey.startsWith(search)) rank = 2
    else if (wordStarts.some(start => searchKey.startsWith(search, start))) rank = 3
    else continue
    if (matches[rank].length < maxSuggestions) matches[rank].push({ key, name })
  }

  return matches.flat().slice(0, maxSuggestions)
}
