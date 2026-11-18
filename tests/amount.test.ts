import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCurrency, parsePrice, priceForInput } from "../src/presentation/lib/amount.ts"

test("a blank price is pending, distinct from a specified zero", () => {
  assert.equal(parsePrice("  "), null)
  assert.equal(parsePrice("0,00"), 0)
  assert.equal(priceForInput(null), "")
  assert.equal(priceForInput(0), "0,00")
})

test("unit prices are parsed into integer cents", () => {
  assert.equal(parsePrice("12,50"), 1250)
  assert.equal(parsePrice("0.1"), 10)
  assert.equal(priceForInput(1250), "12,50")
  for (const text of ["-1", "1,255", "um"]) assert.throws(() => parsePrice(text), /preço válido/)
})

test("currency formatting preserves cents at the safe integer boundary", () => {
  assert.match(formatCurrency(Number.MAX_SAFE_INTEGER), /90\.071\.992\.547\.409,91$/)
})
