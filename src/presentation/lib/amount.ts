import { ShoppingListError } from "../../domain/shopping-list.ts"

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

export function formatCurrency(cents: number) {
  return currency.formatToParts(Math.floor(cents / 100))
    .map(part => part.type === "fraction" ? centFraction(cents) : part.value)
    .join("")
}

export function priceForInput(cents: number | null) {
  return cents === null ? "" : formatCurrency(cents)
}

function centFraction(cents: number) {
  return String(cents % 100).padStart(2, "0")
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
