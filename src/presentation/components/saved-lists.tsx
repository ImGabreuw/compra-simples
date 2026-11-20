import type { SavedShoppingList } from "../../application/shopping-list-repository.ts"
import { getPurchaseTotals, type ShoppingList } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { Button } from "./ui/button.tsx"

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })

type SavedListsProps = {
  entries: SavedShoppingList[]
  currentId: string
  busy: boolean
  onOpen: (id: string) => void
  onArchive: (id: string) => void
}

export function SavedLists({ entries, currentId, busy, onOpen, onArchive }: SavedListsProps) {
  const groups = [
    { id: "drafts", title: "Rascunhos", entries: entries.filter(({ list }) => !list.archived && list.status !== "completed") },
    { id: "completed", title: "Concluídas", entries: entries.filter(({ list }) => !list.archived && list.status === "completed") },
    { id: "archived", title: "Arquivadas", entries: entries.filter(({ list }) => list.archived) },
  ]

  if (!entries.length) return <p className="text-muted-foreground">Suas listas salvas aparecem aqui.</p>

  return (
    <div className="grid max-w-2xl gap-6">
      {groups.filter(group => group.entries.length).map(group => (
        <section key={group.id} aria-labelledby={`saved-${group.id}`}>
          <h2 id={`saved-${group.id}`} className="mb-2 text-lg font-semibold">{group.title}</h2>
          <ul className="grid gap-2">
            {group.entries.map(({ list, createdAt }) => {
              const productNames = list.items.slice(0, 2).map(item => item.name).join(", ")
              const title = productNames ? `${productNames}${list.items.length > 2 ? "…" : ""}` : "Lista vazia"
              const date = new Date(createdAt)
              const label = dateFormat.format(date)
              const draft = group.id === "drafts"
              const openLabel = draft ? "Retomar" : "Ver lista"

              return (
                <li key={list.id} className="rounded-xl border border-border bg-card p-4">
                  <p className="break-words font-semibold">{title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <time dateTime={date.toISOString()}>{label}</time>
                    {list.id === currentId && " · Atual"}
                    {list.status === "completed" && ` · ${formatCurrency(getPurchaseTotals(list).totalCents)}`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="outline" disabled={busy} aria-label={`${openLabel} ${title}, ${label}`} onClick={() => onOpen(list.id)}>
                      {openLabel}
                    </Button>
                    {draft && (
                      <Button variant="ghost" disabled={busy} aria-label={`Arquivar ${title}, ${label}`} onClick={() => onArchive(list.id)}>
                        Arquivar
                      </Button>
                    )}
                  </div>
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
    <ul className="grid max-w-2xl gap-2" aria-label="Produtos da lista arquivada">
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
