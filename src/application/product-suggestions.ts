import { groceryNames } from "../domain/grocery-names.ts"
import { productNameKey, productSearchKey } from "../domain/product-name.ts"
import type { SavedShoppingList } from "./shopping-list-repository.ts"

export type ProductSuggestion = { key: string; name: string }
type PurchasedName = ProductSuggestion & { purchaseCount: number; lastPurchasedAt: number }
type IndexedName = PurchasedName & { searchKey: string; terms: readonly string[] }
export type ProductSuggestionIndex = readonly IndexedName[]

const portuguese = new Intl.Collator("pt-BR")
const maxSuggestions = 5
const numeric = /^\p{N}/u

function searchTerms(search: string): string[] {
  return search.match(/\p{N}+(?:[,.]\p{N}+)*|\p{L}+/gu) ?? []
}

export function buildProductSuggestionIndex(records: readonly SavedShoppingList[], fallback: readonly string[] = []): ProductSuggestionIndex {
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

  for (const name of fallback) {
    const key = productNameKey(name)
    if (!names.has(key)) names.set(key, { key, name, purchaseCount: 0, lastPurchasedAt: 0 })
  }

  return Array.from(names.values())
    .sort((a, b) => {
      const order = b.purchaseCount - a.purchaseCount || b.lastPurchasedAt - a.lastPurchasedAt || portuguese.compare(a.name, b.name)
      if (order !== 0 || a.key === b.key) return order
      return a.key < b.key ? -1 : 1
    })
    .map(entry => {
      const searchKey = productSearchKey(entry.name)
      return { ...entry, searchKey, terms: searchTerms(searchKey) }
    })
}

export const initialProductSuggestions = buildProductSuggestionIndex([], groceryNames)

function matchesTerm(query: string, term: string): boolean {
  return numeric.test(query) ? term === query : term.startsWith(query)
}

function oneEditAway(query: string, term: string): boolean {
  if (Math.abs(query.length - term.length) > 1) return false
  let first = 0
  while (first < query.length && query[first] === term[first]) first++
  if (query.length > term.length) return query.slice(first + 1) === term.slice(first)
  if (query.length < term.length) return query.slice(first) === term.slice(first + 1)
  return query.slice(first + 1) === term.slice(first + 1)
    || (query[first] === term[first + 1] && query[first + 1] === term[first]
      && query.slice(first + 2) === term.slice(first + 2))
}

function termRank(query: readonly string[], terms: readonly string[]): "literal" | "typo" | undefined {
  let literal = 0
  let tolerant = 0
  for (const term of terms) {
    const current = query[literal]
    if (!current) break
    const pendingTypo = query[tolerant]
    if (pendingTypo && matchesTerm(pendingTypo, term)) tolerant++
    if (matchesTerm(current, term)) literal++
    else if (current.length >= 4 && !numeric.test(current) && !numeric.test(term) && oneEditAway(current, term)) {
      tolerant = Math.max(tolerant, literal + 1)
    }
  }
  if (literal === query.length) return "literal"
  if (tolerant === query.length) return "typo"
}

export function suggestProductNames(index: ProductSuggestionIndex, query: string): readonly ProductSuggestion[] {
  const search = productSearchKey(query)
  const queryTerms = searchTerms(search)
  if (queryTerms.join("").length < 2) return []
  const nameKey = productNameKey(query)
  const matches: ProductSuggestion[][] = [[], [], [], [], []]

  for (const { key, name, searchKey, terms } of index) {
    let rank: number
    if (searchKey === search) rank = key === nameKey ? 0 : 1
    else {
      const match = termRank(queryTerms, terms)
      if (!match) continue
      rank = match === "typo" ? 4 : searchKey.startsWith(search) ? 2 : 3
    }
    if (matches[rank].length < maxSuggestions) matches[rank].push({ key, name })
  }

  return matches.flat().slice(0, maxSuggestions)
}
