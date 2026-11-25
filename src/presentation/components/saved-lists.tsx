import { Archive, CalendarDays, ChevronRight, Download, EllipsisVertical, FolderOpen } from "lucide-react"
import { DropdownMenu } from "radix-ui"
import { useState } from "react"
import type { SavedShoppingList } from "../../application/shopping-list-repository.ts"
import { getEstimatedTotals, getPurchaseTotals, type ShoppingList } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { cn } from "../lib/utils.ts"
import { Button } from "./ui/button.tsx"
import { EmptyState } from "./workspace.tsx"

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
const menuItem = "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm font-medium outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:cursor-default data-disabled:opacity-50"

type ListFilter = "all" | "drafts" | "completed" | "archived"

const emptyTitle: Record<ListFilter, string> = {
  all: "Suas listas aparecem aqui",
  drafts: "Nenhum rascunho",
  completed: "Nenhuma compra concluída",
  archived: "Nenhuma lista arquivada",
}

function SavedListCard({ entry, busy, onOpen, onArchive, onDownload }: {
  entry: SavedShoppingList
  busy: boolean
  onOpen: () => void
  onArchive?: () => void
  onDownload: () => void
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
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 p-1.5 sm:p-2">
      <Button variant="ghost"
        className="group min-h-14 min-w-0 justify-between gap-2 rounded-xl px-2.5 text-left whitespace-normal sm:px-3"
        disabled={busy} aria-label={`Abrir lista de ${dateTime}, ${totalLabel.toLowerCase()} ${formatCurrency(totalCents)}`} onClick={onOpen}>
        <span className="min-w-0 sm:grid sm:flex-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)] sm:items-center sm:gap-4">
          <time dateTime={date.toISOString()} className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
            {dateFormat.format(date)}
          </time>
          <span className="block font-semibold tracking-tight break-words tabular-nums">{formatCurrency(totalCents)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-2 font-semibold text-accent-foreground group-hover:bg-primary group-hover:text-primary-foreground">
          Abrir
          <ChevronRight aria-hidden="true" className="size-4" />
        </span>
      </Button>
      <div className="border-l border-border pl-1">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={busy}
              aria-label={`Opções da lista de ${dateTime}`} title="Opções da lista">
              <EllipsisVertical aria-hidden="true" className="size-5" />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={12}
              className="z-40 min-w-40 rounded-lg border border-border bg-card p-1 text-foreground shadow-lg">
              <DropdownMenu.Item className={menuItem} disabled={!list.items.length} onSelect={onDownload}>
                <Download aria-hidden="true" className="size-4" />
                Baixar lista
              </DropdownMenu.Item>
              {onArchive && (
                <DropdownMenu.Item className={menuItem} onSelect={onArchive}>
                  <Archive aria-hidden="true" className="size-4" />
                  Arquivar
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </li>
  )
}

type SavedListsProps = {
  entries: SavedShoppingList[]
  busy: boolean
  onOpen: (id: string) => void
  onArchive: (id: string) => void
  onDownload: (list: ShoppingList) => void
  onView: (entry: SavedShoppingList) => void
}

export function SavedLists({ entries, busy, onOpen, onArchive, onDownload, onView }: SavedListsProps) {
  const [filter, setFilter] = useState<ListFilter>("all")
  const completed = entries.filter(({ list }) => !list.archived && list.status === "completed")
    .sort((left, right) => (right.list.completedAt ?? right.createdAt) - (left.list.completedAt ?? left.createdAt))
  const groups = [
    { id: "drafts", title: "Rascunhos", entries: entries.filter(({ list }) => !list.archived && list.status !== "completed") },
    { id: "completed", title: "Concluídas", entries: completed },
    { id: "archived", title: "Arquivadas", entries: entries.filter(({ list }) => list.archived) },
  ] as const
  const filters = [
    { id: "all", title: "Todas", count: entries.length },
    ...groups.map(group => ({ id: group.id, title: group.title, count: group.entries.length })),
  ] as const
  const visibleGroups = groups.filter(group => (filter === "all" || group.id === filter) && group.entries.length)

  return (
    <div className="grid gap-4 sm:gap-5">
      <div className="surface grid grid-cols-2 gap-1.5 p-1.5 min-[480px]:grid-cols-4 sm:w-fit" role="group" aria-label="Filtrar listas">
        {filters.map(option => (
          <button
            key={option.id} type="button" aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring sm:px-3",
              filter === option.id ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {option.title}
            <span className="text-xs font-medium tabular-nums">{option.count}</span>
          </button>
        ))}
      </div>
      {visibleGroups.length ? visibleGroups.map(group => (
        <section key={group.id} className="surface" aria-labelledby={`saved-${group.id}`}>
          <div className="border-b border-border px-4 py-3.5 sm:px-5">
            <h2 id={`saved-${group.id}`} className="font-semibold tracking-tight">{group.title}</h2>
          </div>
          <ul className="divide-y divide-border">
            {group.entries.map(entry => (
              <SavedListCard
                key={entry.list.id}
                entry={entry}
                busy={busy}
                onOpen={group.id === "drafts" ? () => onOpen(entry.list.id) : () => onView(entry)}
                onArchive={group.id === "drafts" ? () => onArchive(entry.list.id) : undefined}
                onDownload={() => onDownload(entry.list)}
              />
            ))}
          </ul>
        </section>
      )) : (
        <EmptyState icon={FolderOpen} title={emptyTitle[filter]} />
      )}
    </div>
  )
}
