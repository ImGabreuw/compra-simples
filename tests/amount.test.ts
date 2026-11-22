import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCurrency, formatItemQuantity, formatPricePerKilogram, parsePrice, parseQuantity, priceForInput, quantityForInput } from "../src/presentation/lib/amount.ts"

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

test("weights accept positive decimals and display kilograms without trailing zeros", () => {
  assert.equal(parseQuantity("0,1", "kg"), 100)
  assert.equal(parseQuantity("0.1", "kg"), 100)
  assert.equal(parseQuantity("0,750", "kg"), 750)
  assert.equal(parseQuantity("1.125", "kg"), 1125)
  assert.equal(parseQuantity("0,001", "kg"), 1)
  assert.equal(formatItemQuantity(100, "kg"), "0,1 kg")
  assert.equal(quantityForInput(1010, "kg"), "1,01")
  assert.equal(quantityForInput(1000, "kg"), "1")
  for (const value of ["", "0", "0,000", "-1", "0,0001", "1e2"]) assert.throws(() => parseQuantity(value, "kg"), /peso/)
})

test("unit counts accept only integers starting at one", () => {
  assert.equal(parseQuantity("1", "un"), 1)
  assert.equal(parseQuantity("12", "un"), 12)
  for (const value of ["", "0", "-1", "0,1", "1,5", "1.5", "1.0", "1e2"]) {
    assert.throws(() => parseQuantity(value, "un"), /quantidade inteira de pelo menos 1/)
  }
})

test("the price per kilogram rounds to cents", () => {
  assert.match(formatPricePerKilogram(750, 750)!, /^R\$\s10,00\/kg$/)
  assert.match(formatPricePerKilogram(1, 400)!, /^R\$\s0,03\/kg$/)
  assert.match(formatPricePerKilogram(0, 750)!, /^R\$\s0,00\/kg$/)
  assert.equal(formatPricePerKilogram(null, 750), null)
})
