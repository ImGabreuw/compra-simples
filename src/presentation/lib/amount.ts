import { getPricePerKilogramCents, gramsPerKilogram, ShoppingListError, type ItemUnit } from "../../domain/shopping-list.ts"

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

export function formatCurrency(cents: number | bigint) {
  const reais = typeof cents === "bigint" ? cents / 100n : Math.floor(cents / 100)
  const centavos = typeof cents === "bigint" ? cents % 100n : cents % 100
  return currency.formatToParts(reais)
    .map(part => part.type === "fraction" ? String(centavos).padStart(2, "0") : part.value)
    .join("")
}

export function priceForInput(cents: number | null) {
  return cents === null ? "" : formatCurrency(cents)
}

export function formatPricePerKilogram(portionCents: number | null | undefined, grams: number | null) {
  const cents = getPricePerKilogramCents(portionCents, grams)
  return cents === null ? null : `${formatCurrency(cents)}/kg`
}

export function quantityForInput(quantity: number, unit: ItemUnit) {
  if (unit === "un") return String(quantity)
  const whole = Math.floor(quantity / gramsPerKilogram)
  const fraction = String(quantity % gramsPerKilogram).padStart(3, "0").replace(/0+$/, "")
  return fraction ? `${whole},${fraction}` : String(whole)
}

export function formatItemQuantity(quantity: number, unit: ItemUnit) {
  return `${quantityForInput(quantity, unit)} ${unit === "kg" ? "kg" : "un."}`
}

export function parseQuantity(value: string, unit: ItemUnit) {
  const text = value.trim()
  if (unit === "kg") {
    const match = /^(\d*)(?:[,.](\d{1,3}))?$/.exec(text)
    const grams = match ? Number(match[1]) * gramsPerKilogram + Number((match[2] ?? "").padEnd(3, "0")) : 0
    if (!Number.isSafeInteger(grams) || grams <= 0) {
      throw new ShoppingListError("Informe um peso em kg maior que zero, com até 3 casas decimais.")
    }
    return grams
  }
  const quantity = Number(text)
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(quantity) || quantity < 1) {
    throw new ShoppingListError("Informe uma quantidade inteira de pelo menos 1.")
  }
  return quantity
}

export function parsePrice(value: string): number | null {
  const text = value.trim().replace(/^R\$\s*/, "")
  if (!text) return null
  const amount = /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(text) ? text.replaceAll(".", "") : text
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(amount)
  if (!match) throw new ShoppingListError("Informe um preço válido, como 1,25.")
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"))
  if (!Number.isSafeInteger(cents)) throw new ShoppingListError("O preço ultrapassa o valor permitido.")
  return cents
}
