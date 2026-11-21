import { ChevronRight, ClipboardList, FolderOpen, House, ReceiptText, ShoppingCart, type LucideIcon } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { cn } from "../lib/utils.ts"

export type PurchaseStep = "list" | "shopping" | "review"

const steps = [
  { id: "list", label: "Lista", icon: ClipboardList },
  { id: "shopping", label: "Comprar", icon: ShoppingCart },
  { id: "review", label: "Revisar", icon: ReceiptText },
] as const

export function WorkspaceNavigation({ active, inHistory, canOpen, openStep, openHistory, historyDisabled }: {
  active?: PurchaseStep
  inHistory: boolean
  canOpen: (step: PurchaseStep) => boolean
  openStep: (step: PurchaseStep) => void
  openHistory: () => void
  historyDisabled: boolean
}) {
  return (
    <nav aria-label="Navegação principal" className="sticky top-[65px] z-20 border-b border-border bg-card lg:static lg:z-auto lg:border-r lg:border-b-0 lg:bg-transparent">
      <div className="px-3 py-2 sm:px-7 lg:sticky lg:top-[65px] lg:px-4 lg:pt-9">
        <p className="mb-3 hidden px-3 text-[0.6875rem] font-semibold tracking-[0.13em] text-muted-foreground uppercase lg:block">
          Etapas da compra
        </p>
        <ol className="grid grid-cols-3 gap-1 lg:grid-cols-1 lg:gap-1.5" aria-label="Etapas da compra">
          {steps.map(({ id, label, icon: Icon }) => (
            <li key={id} className="min-w-0">
              <button
                type="button"
                aria-current={active === id ? "step" : undefined}
                disabled={active !== id && !canOpen(id)}
                onClick={() => { if (active !== id) openStep(id) }}
                className={cn(
                  "flex min-h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:justify-start lg:gap-3 lg:px-3",
                  active === id
                    ? "cursor-default bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-55",
                )}
              >
                <Icon aria-hidden="true" className="size-[17px] shrink-0" strokeWidth={1.9} />
                {label}
                {active === id && <ChevronRight aria-hidden="true" className="ml-auto hidden size-3.5 lg:block" />}
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-5 hidden border-t border-border pt-5 lg:block">
          <button
            type="button"
            aria-current={inHistory ? "page" : undefined}
            disabled={historyDisabled}
            onClick={openHistory}
            className={cn(
              "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-55",
              inHistory ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <FolderOpen aria-hidden="true" className="size-[17px] shrink-0" strokeWidth={1.9} />
            Minhas listas
          </button>
        </div>
      </div>
    </nav>
  )
}

export function PageHeading({ title, description, icon: Icon, headingRef, children }: {
  title: string
  description?: string
  icon?: LucideIcon
  headingRef?: Ref<HTMLHeadingElement>
  children?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-7">
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        {Icon && (
          <span className="hidden size-12 shrink-0 place-items-center rounded-xl border border-primary/15 bg-accent text-primary sm:grid">
            <Icon aria-hidden="true" className="size-[21px]" strokeWidth={1.8} />
          </span>
        )}
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="scroll-mt-36 text-[1.65rem] leading-tight font-semibold tracking-[-0.045em] outline-none sm:text-[2rem] lg:scroll-mt-24">
            {title}
          </h1>
          {description && <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children && <div className="flex max-w-full flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon = House, title, description }: {
  icon?: LucideIcon
  title: string
  description?: string
}) {
  return (
    <div className="surface grid justify-items-center gap-2.5 px-5 py-11 text-center sm:py-14">
      <span className="mb-1 grid size-12 place-items-center rounded-xl bg-accent text-primary">
        <Icon aria-hidden="true" className="size-6" strokeWidth={1.65} />
      </span>
      <p className="font-semibold tracking-tight">{title}</p>
      {description && <p className="max-w-72 text-sm leading-6 text-muted-foreground">{description}</p>}
    </div>
  )
}
