import { Archive, ChevronRight, ReceiptText, ShoppingCart } from "lucide-react"
import type { SavedShoppingList } from "../../application/shopping-list-repository.ts"
import { getPurchaseTotals, type ShoppingList } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { Button } from "./ui/button.tsx"

const listDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
const purchaseDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" })

type SavedListsProps = {
  entries: SavedShoppingList[]
  currentId: string
  busy: boolean
  onOpen: (id: string) => void
  onArchive: (id: string) => void
  onViewReceipt: (entry: SavedShoppingList) => void
  onBuyAgain: (list: ShoppingList) => void
}

export function SavedLists({ entries, currentId, busy, onOpen, onArchive, onViewReceipt, onBuyAgain }: SavedListsProps) {
  const completed = entries.filter(({ list }) => !list.archived && list.status === "completed")
    .sort((left, right) => (right.list.completedAt ?? right.createdAt) - (left.list.completedAt ?? left.createdAt))
  const groups = [
    { id: "drafts", title: "Rascunhos", entries: entries.filter(({ list }) => !list.archived && list.status !== "completed") },
    { id: "completed", title: "Concluídas", entries: completed },
    { id: "archived", title: "Arquivadas", entries: entries.filter(({ list }) => list.archived) },
  ]

  if (!entries.length) return <p className="text-muted-foreground">Suas listas salvas aparecem aqui.</p>

  return (
    <div className="grid w-full gap-6">
      {groups.filter(group => group.entries.length).map(group => (
        <section key={group.id} aria-labelledby={`saved-${group.id}`}>
          <h2 id={`saved-${group.id}`} className="mb-2 text-lg font-semibold">{group.title}</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {group.entries.map(entry => {
              const { list, createdAt } = entry
              if (list.status === "completed") {
                const date = new Date(list.completedAt ?? createdAt)
                const label = purchaseDateFormat.format(date)

                return (
                  <li key={list.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4">
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 sm:justify-start">
                      <time dateTime={date.toISOString()} className="text-sm text-muted-foreground">{label}</time>
                      <p className="break-all font-semibold tabular-nums">{formatCurrency(getPurchaseTotals(list).totalCents)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="flex-1 sm:flex-none" disabled={busy} aria-label={`Ver cupom de ${label}`} onClick={() => onViewReceipt(entry)}>
                        <ReceiptText aria-hidden="true" />
                        Cupom
                      </Button>
                      <Button variant="secondary" className="flex-1 sm:flex-none" disabled={busy} aria-label={`Comprar novamente a lista de ${label}`} onClick={() => onBuyAgain(list)}>
                        <ShoppingCart aria-hidden="true" />
                        Comprar novamente
                      </Button>
                    </div>
                  </li>
                )
              }

              const productNames = list.items.slice(0, 2).map(item => item.name).join(", ")
              const title = productNames ? `${productNames}${list.items.length > 2 ? "…" : ""}` : "Lista vazia"
              const date = new Date(createdAt)
              const label = listDateFormat.format(date)
              const draft = group.id === "drafts"
              const openLabel = draft ? "Abrir lista" : "Abrir lista arquivada"

              return (
                <li key={list.id} className="flex items-center gap-1 p-1.5 sm:gap-2 sm:px-2">
                  <Button
                    variant="ghost"
                    className="min-w-0 flex-1 justify-between px-2.5 text-left whitespace-normal sm:px-3"
                    disabled={busy}
                    aria-label={`${openLabel} ${title}, ${label}`}
                    onClick={() => onOpen(list.id)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-base font-semibold">{title}</span>
                      <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
                        <time dateTime={date.toISOString()}>{label}</time>
                        {draft && list.id === currentId && " · Atual"}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
                  </Button>
                  {draft && (
                    <Button variant="ghost" size="icon" disabled={busy} title="Arquivar" aria-label={`Arquivar ${title}, ${label}`} onClick={() => onArchive(list.id)}>
                      <Archive aria-hidden="true" className="size-5 text-muted-foreground" />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function ArchivedList({ list }: { list: ShoppingList }) {
  if (!list.items.length) return <p className="text-muted-foreground">Lista vazia</p>

  return (
    <ul className="grid w-full gap-2" aria-label="Produtos da lista arquivada">
      {list.items.map(item => {
        const quantity = item.checked ? item.purchasedQuantity : item.plannedQuantity
        const price = item.checked ? item.unitPriceCents : item.desiredUnitPriceCents
        return (
          <li key={item.id} className="rounded-xl border border-border bg-card p-4">
            <p className="break-words font-semibold">{item.name}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {quantity ?? 1} un.
              {price != null && ` · ${formatCurrency(price)} por un.`}
              {item.checked && " · Comprado"}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
