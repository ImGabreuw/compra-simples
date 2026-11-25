import assert from "node:assert/strict"
import { test } from "node:test"
import { buildProductSuggestionIndex, suggestProductNames } from "../src/application/product-suggestions.ts"
import type { SavedShoppingList } from "../src/application/shopping-list-repository.ts"
import { productNameKey, productSearchKey } from "../src/domain/product-name.ts"
import type { ShoppingList } from "../src/domain/shopping-list.ts"

function purchase(id: string, createdAt: number, names: string[], details: Partial<Pick<ShoppingList, "status" | "completedAt" | "archived">> = {}, unchecked: string[] = []): SavedShoppingList {
  return {
    createdAt,
    list: {
      id, status: "completed", ...details,
      items: [...names, ...unchecked].map((name, index) => {
        const checked = index < names.length
        return {
          id: `${id}-${index}`, name, checked, plannedQuantity: 1,
          purchasedQuantity: checked ? 1 : null, unitPriceCents: checked ? 250 : null,
        }
      }),
    },
  }
}

function suggestions(records: SavedShoppingList[], query: string) {
  return suggestProductNames(buildProductSuggestionIndex(records), query).map(item => item.name)
}

test("the analysis key preserves distinctions that the search key may ignore", () => {
  assert.equal(productNameKey("  PA\u0303O  FRANCÊS  "), "pão francês")
  assert.notEqual(productNameKey("Pão francês"), productNameKey("pao frances"))
  assert.equal(productSearchKey("Pão francês"), productSearchKey("pao frances"))
  assert.notEqual(productNameKey("Leite 1,5 L"), productNameKey("Leite 15 L"))
  assert.notEqual(productNameKey("Leite integral 1 L"), productNameKey("Leite sem lactose 1 L"))
})

test("suggestions come only from purchased lines in completed lists", () => {
  const records = [
    purchase("plan", 5, ["Pão de queijo"], { status: "planning" }),
    purchase("shopping", 4, ["Pão de milho"], { status: "shopping" }),
    purchase("review", 3, ["Pão de forma"], { status: "review" }),
    purchase("archive", 2, ["Pão caseiro"], { status: "review", archived: true }),
    purchase("completed", 1, ["Pão francês"], {}, ["Pão doce"]),
  ]
  assert.deepEqual(suggestions(records, "pao"), ["Pão francês"])
  assert.deepEqual(suggestions(records, "p"), [])
  assert.deepEqual(suggestions(records, "  "), [])
  assert.deepEqual(suggestions(records, "pno"), [])
  assert.deepEqual(suggestions([], "pao"), [])
})

test("full matches precede name prefixes and word prefixes, including prefixes after punctuation", () => {
  const records = [
    purchase("1", 100, ["Pão", "pao", "Pão francês", "Minipão", "Farinha-pão de mel", "Arroz 1 kg", "Arroz 5 kg"]),
    purchase("2", 200, ["pao", "Pão francês", "Farinha-pão de mel"]),
    purchase("3", 300, ["Farinha-pão de mel"]),
  ]
  assert.deepEqual(suggestions(records, "pão"), ["Pão", "pao", "Pão francês", "Farinha-pão de mel"])
  assert.deepEqual(suggestions(records, "pao"), ["pao", "Pão", "Pão francês", "Farinha-pão de mel"])
  assert.deepEqual(suggestions(records, "pao  de"), ["Farinha-pão de mel"])
  assert.deepEqual(suggestions(records, "arroz"), ["Arroz 1 kg", "Arroz 5 kg"])
  assert.deepEqual(suggestions(records, "arroz 5"), ["Arroz 5 kg"])
})

test("ranking counts distinct purchases and uses completion date to select the latest spelling and rank ties", () => {
  const records = [
    purchase("1", 500, ["Pão integral", "PÃO INTEGRAL", " Pão integral ", "Pão", "Pão brioche"], { completedAt: 1_000 }),
    purchase("2", 600, ["PÃO", "Pão caseiro"], { completedAt: 900 }),
    purchase("legacy", 700, ["PAO Suíço", "Pão caseiro", "pão brioche"]),
    purchase("4", 400, ["pão integral"], { completedAt: 1_300 }),
  ]
  const expected = ["pão integral", "Pão", "Pão brioche", "Pão caseiro", "PAO Suíço"]
  assert.deepEqual(suggestions(records, "pa"), expected)
  assert.deepEqual(suggestions(records.toReversed(), "pa"), expected)
  assert.deepEqual(suggestions(records.slice(0, 3), "pa"), ["Pão", "Pão brioche", "Pão caseiro", " Pão integral ", "PAO Suíço"])
})

test("ranking uses Portuguese collation for equal frequencies and dates and caps results after applying relevance", () => {
  const records = [purchase("1", 10, [
    "Café Z", "Café Grão", "Café Forte", "Café Escuro", "Café Descafeinado", "Café Claro", "Café Ácido", "Café",
  ])]
  assert.deepEqual(suggestions(records, "cafe"), ["Café", "Café Ácido", "Café Claro", "Café Descafeinado", "Café Escuro"])
})

test("incremental queries match partial words even when the name contains words in between", () => {
  const records = [purchase("1", 10, ["Leite integral sem lactose 1 L", "Leite condensado"])]
  const expected = ["Leite integral sem lactose 1 L"]
  assert.deepEqual(suggestions(records, "le lac"), expected)
  assert.deepEqual(suggestions(records, "le lac "), expected)
  assert.deepEqual(suggestions(records, "le lac 1l"), expected)
})

test("one typo suggests the saved spelling behind literal matches without relaxing package sizes", () => {
  const records = [purchase("1", 10, ["Arroz 1 kg", "Arroz 10 kg", "Aroz parboilizado", "Leite 1,5 L", "Leite 15 L"])]
  assert.deepEqual(suggestions(records, "aroz"), ["Aroz parboilizado", "Arroz 1 kg", "Arroz 10 kg"])
  assert.deepEqual(suggestions(records, "aroz 1kg"), ["Arroz 1 kg"])
  assert.deepEqual(suggestions(records, "leiet 1,5"), ["Leite 1,5 L"])
  assert.deepEqual(suggestions(records, "leite 1"), [])
  assert.deepEqual(suggestions(records, "arz"), [])
})
