import { Archive, ChevronRight, Eye } from "lucide-react"
import type { SavedShoppingList } from "../../application/shopping-list-repository.ts"
import { getPurchaseTotals } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { cn } from "../lib/utils.ts"
import { Button } from "./ui/button.tsx"

const listDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
const purchaseDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" })

type SavedListsProps = {
  entries: SavedShoppingList[]
  busy: boolean
  onOpen: (id: string) => void
  onArchive: (id: string) => void
  onView: (entry: SavedShoppingList) => void
}

export function SavedLists({ entries, busy, onOpen, onArchive, onView }: SavedListsProps) {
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
          <ul className={group.id === "drafts" ? "grid gap-2" : "divide-y divide-border rounded-xl border border-border bg-card"}>
            {group.entries.map(entry => {
              const { list, createdAt } = entry
              const finished = list.status === "completed"
              const names = list.items.slice(0, 2).map(item => item.name).join(", ")
              const title = names ? `${names}${list.items.length > 2 ? "…" : ""}` : "Lista vazia"
              const date = new Date(list.completedAt ?? createdAt)
              const label = (finished ? purchaseDateFormat : listDateFormat).format(date)
              const draft = group.id === "drafts"
              if (draft) {
                return (
                  <li key={list.id} className="flex items-center gap-1 rounded-xl border border-border bg-card p-1.5 sm:gap-2 sm:px-2">
                    <Button
                      variant="ghost"
                      className="min-h-14 min-w-0 flex-1 justify-between px-2.5 text-left whitespace-normal sm:px-3"
                      disabled={busy}
                      aria-label={`Abrir lista ${title}, ${label}`}
                      onClick={() => onOpen(list.id)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-base font-semibold">{title}</span>
                        <time dateTime={date.toISOString()} className="mt-0.5 block text-sm font-normal text-muted-foreground">{label}</time>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
                    </Button>
                    <div className="border-l border-border pl-1.5">
                      <Button variant="ghost" size="icon" disabled={busy} title="Arquivar" aria-label={`Arquivar ${title}, ${label}`} onClick={() => onArchive(list.id)}>
                        <Archive aria-hidden="true" className="size-5 text-muted-foreground" />
                      </Button>
                    </div>
                  </li>
                )
              }

              const time = <time dateTime={date.toISOString()} className="text-sm text-muted-foreground">{label}</time>
              return (
                <li key={list.id} className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
                  <div className={cn("min-w-0", finished && "flex flex-wrap items-baseline gap-x-4 gap-y-0.5")}>
                    {finished ? time : <p className="truncate font-semibold">{title}</p>}
                    {finished ? <p className="break-all font-semibold tabular-nums">{formatCurrency(getPurchaseTotals(list).totalCents)}</p> : time}
                  </div>
                  <Button
                    variant="outline"
                    disabled={busy}
                    aria-label={finished ? `Ver compra de ${label}` : `Ver lista arquivada ${title}, ${label}`}
                    onClick={() => onView(entry)}
                  >
                    <Eye aria-hidden="true" />
                    Ver
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
