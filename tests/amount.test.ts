import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCurrency, formatItemQuantity, formatPricePerKilogram, parsePrice, parseQuantity, priceForInput } from "../src/presentation/lib/amount.ts"

test("a blank price is pending, distinct from a specified zero", () => {
  assert.equal(parsePrice("  "), null)
  assert.equal(parsePrice("0,00"), 0)
  assert.equal(priceForInput(null), "")
  assert.match(priceForInput(0), /^R\$\s0,00$/)
})

test("unit prices are parsed into integer cents", () => {
  assert.equal(parsePrice("12,50"), 1250)
  assert.equal(parsePrice("0.1"), 10)
  assert.match(priceForInput(1250), /^R\$\s12,50$/)
  assert.equal(parsePrice("R$ 1.234,56"), 123456)
  for (const text of ["-1", "1,255", "um"]) assert.throws(() => parsePrice(text), /preço válido/)
})

test("currency formatting preserves cents at the safe integer boundary", () => {
  assert.match(formatCurrency(Number.MAX_SAFE_INTEGER), /90\.071\.992\.547\.409,91$/)
  assert.equal(parsePrice(priceForInput(Number.MAX_SAFE_INTEGER)), Number.MAX_SAFE_INTEGER)
})

test("weight input keeps gram precision and rounds the price per kilogram in cents", () => {
  assert.equal(parseQuantity("0,750", "kg"), 750)
  assert.equal(parseQuantity("1.125", "kg"), 1125)
  assert.equal(formatItemQuantity(750, "kg"), "0,750 kg")
  assert.match(formatPricePerKilogram(750, 750)!, /^R\$\s10,00\/kg$/)
  assert.match(formatPricePerKilogram(1, 400)!, /^R\$\s0,03\/kg$/)
  assert.match(formatPricePerKilogram(0, 750)!, /^R\$\s0,00\/kg$/)
  assert.equal(formatPricePerKilogram(null, 750), null)
  for (const value of ["", "0", "-1", "0,0001", "1e2"]) assert.throws(() => parseQuantity(value, "kg"), /peso/)
  assert.throws(() => parseQuantity("0.750", "un"), /quantidade inteira/)
})
