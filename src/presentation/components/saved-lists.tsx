import { Archive, ArrowUpRight } from "lucide-react"
import type { SavedShoppingList } from "../../application/shopping-list-repository.ts"
import { getEstimatedTotals, getPurchaseTotals } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { Button } from "./ui/button.tsx"

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" })
const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })

function SavedListCard({ entry, busy, onOpen, onArchive }: {
  entry: SavedShoppingList
  busy: boolean
  onOpen: () => void
  onArchive?: () => void
}) {
  const { list, createdAt } = entry
  const date = new Date(list.completedAt ?? createdAt)
  const dateTime = dateTimeFormat.format(date)
  const estimated = list.status !== "completed" && !(list.archived && list.items.some(item => item.checked))
  const { totalCents, pendingCount } = estimated ? getEstimatedTotals(list) : getPurchaseTotals(list)
  const totalLabel = estimated
    ? pendingCount ? "Estimativa parcial" : "Total estimado"
    : pendingCount ? "Total parcial" : "Total"

  return (
    <li className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-2 pl-4">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <time dateTime={date.toISOString()} className="text-sm text-muted-foreground">{dateFormat.format(date)}</time>
        <p className="min-w-0 break-all font-semibold tabular-nums">
          <span className="sr-only">{totalLabel} </span>
          {formatCurrency(totalCents)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onArchive && (
          <Button variant="ghost" size="icon" disabled={busy} title="Arquivar" aria-label={`Arquivar lista de ${dateTime}`} onClick={onArchive}>
            <Archive aria-hidden="true" className="size-5 text-muted-foreground" />
          </Button>
        )}
        <Button variant="outline" size="icon" disabled={busy} title="Abrir lista" aria-label={`Abrir lista de ${dateTime}`} onClick={onOpen}>
          <ArrowUpRight aria-hidden="true" className="size-5" />
        </Button>
      </div>
    </li>
  )
}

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
          <ul className="grid gap-2">
            {group.entries.map(entry => (
              <SavedListCard
                key={entry.list.id}
                entry={entry}
                busy={busy}
                onOpen={group.id === "drafts" ? () => onOpen(entry.list.id) : () => onView(entry)}
                onArchive={group.id === "drafts" ? () => onArchive(entry.list.id) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
