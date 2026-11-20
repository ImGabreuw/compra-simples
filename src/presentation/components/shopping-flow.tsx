import { CheckCircle2, ClipboardList, Plus, Trash2 } from "lucide-react"
import type { ComponentProps, FormEvent } from "react"
import type { ShoppingListActions } from "../../application/shopping-list-actions.ts"
import {
  getEstimatedItemSubtotal,
  getEstimatedTotals,
  getItemSubtotal,
  getPurchaseTotals,
  ShoppingListError,
  type ShoppingItem,
  type ShoppingList,
} from "../../domain/shopping-list.ts"
import { formatCurrency, parsePrice, priceForInput } from "../lib/amount.ts"
import { cn } from "../lib/utils.ts"
import { Button } from "./ui/button.tsx"
import { Checkbox } from "./ui/checkbox.tsx"
import { Input } from "./ui/input.tsx"
import { Label } from "./ui/label.tsx"

export type FlowProps = {
  list: ShoppingList
  actions: ShoppingListActions
  run: (key: string, action: () => Promise<ShoppingList>) => Promise<boolean>
  pending: Record<string, number>
  errors: Record<string, string>
}

export const reviewFormId = "receipt-review"

const panel = "rounded-xl border border-border bg-card"
const fieldGroup = "grid gap-1.5"
const itemList = "grid gap-2"

export function InlineError({ message }: { message?: string }) {
  if (!message) return null
  return <p role="alert" className="mt-2 text-sm font-medium text-destructive">{message}</p>
}

function PriceInput({ onBlur, ...props }: ComponentProps<typeof Input>) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      placeholder={priceForInput(0)}
      onBlur={event => {
        const input = event.currentTarget
        try {
          input.value = priceForInput(parsePrice(input.value))
        } catch (error) {
          if (!(error instanceof ShoppingListError)) throw error
        }
        onBlur?.(event)
      }}
    />
  )
}

export function ListEditor({ list, actions, run, pending, errors }: FlowProps) {
  const canEditExistingItems = list.status === "planning"

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get("name"))
    const quantity = Number(data.get("quantity"))
    const desiredPrice = String(data.get("desired-price"))
    if (await run("add", () => actions.addItem(list.id, name, quantity, parsePrice(desiredPrice)))) {
      form.reset()
      form.querySelector("input")?.focus()
    }
  }

  return (
    <div className="grid gap-5">
      <form onSubmit={addItem} className={cn(panel, "p-4 sm:p-5")}>
        <div className="grid grid-cols-[minmax(0,1fr)_5.25rem] items-end gap-3">
          <div className={fieldGroup}>
            <Label htmlFor="product-name">Produto</Label>
            <Input id="product-name" name="name" placeholder="Ex. Ovos" required autoComplete="off" />
          </div>
          <div className={fieldGroup}>
            <Label htmlFor="product-quantity">Un.</Label>
            <Input id="product-quantity" name="quantity" type="number" min="1" step="1" defaultValue="1" required />
          </div>
          <div className="col-span-2 flex flex-wrap items-end gap-3">
            <div className={cn(fieldGroup, "min-w-0 flex-1 basis-40")}>
              <Label htmlFor="desired-price">Preço por un. (opcional)</Label>
              <PriceInput id="desired-price" name="desired-price" />
            </div>
            <Button type="submit" disabled={!!pending.add}>
              <Plus aria-hidden="true" />
              Adicionar
            </Button>
          </div>
        </div>
        <InlineError message={errors.add} />
      </form>

      {list.items.length ? (
        <ul className={itemList} aria-label="Produtos da lista">
          {list.items.map(item => {
            const key = `plan-${item.id}`
            const priceKey = `desired-price-${item.id}`
            const quantityKey = `planned-quantity-${item.id}`
            const estimatedSubtotal = getEstimatedItemSubtotal(item)
            return (
              <li key={item.id} className={cn(panel, "p-3.5 sm:px-5")}>
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 break-words font-semibold">{item.name}</span>
                  {canEditExistingItems && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remover ${item.name}`}
                      disabled={!!pending[key]}
                      onClick={() => void run(key, () => actions.removeItem(list.id, item.id))}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                  {!canEditExistingItems && item.checked && (
                    <span className="shrink-0 text-sm font-medium text-muted-foreground">
                      Comprado
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_5.25rem] items-end gap-3">
                  <div className={fieldGroup}>
                    <Label htmlFor={priceKey}>Preço</Label>
                    <PriceInput
                      id={priceKey}
                      aria-label={`Preço desejado por unidade de ${item.name}`}
                      aria-invalid={!!errors[priceKey]}
                      defaultValue={priceForInput(item.desiredUnitPriceCents ?? null)}
                      onBlur={event => {
                        const value = event.currentTarget.value
                        if (value !== priceForInput(item.desiredUnitPriceCents ?? null) || errors[priceKey]) {
                          void run(priceKey, () => actions.setDesiredUnitPrice(list.id, item.id, parsePrice(value)))
                        }
                      }}
                    />
                  </div>
                  <div className={fieldGroup}>
                    <Label htmlFor={canEditExistingItems ? quantityKey : undefined}>Un.</Label>
                    {canEditExistingItems ? (
                      <Input
                        id={quantityKey}
                        aria-label={`Quantidade na lista de ${item.name}`}
                        type="number"
                        min="1"
                        step="1"
                        defaultValue={item.plannedQuantity ?? 1}
                        onBlur={event => {
                          const quantity = Number(event.currentTarget.value)
                          if (quantity !== item.plannedQuantity) {
                            void run(key, () => actions.setPlannedQuantity(list.id, item.id, quantity))
                          }
                        }}
                      />
                    ) : (
                      <p className="flex min-h-11 items-center text-sm tabular-nums text-muted-foreground">
                        {item.plannedQuantity}
                      </p>
                    )}
                  </div>
                </div>
                {estimatedSubtotal !== null && (item.plannedQuantity ?? 0) > 1 && (
                  <p className="mt-3 text-right text-sm text-muted-foreground">
                    Subtotal <span className="ml-1 font-semibold tabular-nums text-foreground">{formatCurrency(estimatedSubtotal)}</span>
                  </p>
                )}
                <InlineError message={errors[key]} />
                <InlineError message={errors[priceKey]} />
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-4 py-12 text-center">
          <div className="mb-2 grid size-12 place-items-center rounded-xl bg-accent text-accent-foreground">
            <ClipboardList aria-hidden="true" className="size-6" strokeWidth={1.65} />
          </div>
          <p className="font-semibold">Sua lista está vazia</p>
          <p className="max-w-65 text-sm text-muted-foreground">Adicione o primeiro produto para iniciar a compra.</p>
        </div>
      )}
    </div>
  )
}

export function Shopping({ list, actions, run, pending, errors }: FlowProps) {
  return (
    <ul className={itemList} aria-label="Produtos da compra">
      {list.items.map(item => {
        const key = `check-${item.id}`
        const quantityKey = `bought-quantity-${item.id}`
        const id = `shopping-${item.id}`
        const quantity = item.purchasedQuantity ?? item.plannedQuantity ?? 1
        return (
          <li key={item.id} className={cn(panel, item.checked && "border-primary/20 bg-accent/75")}>
            <div className="flex min-h-17 items-center gap-3.5 px-4 sm:px-5">
              <Label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 py-3.5">
                <Checkbox
                  id={id}
                  checked={item.checked}
                  disabled={!!pending[key]}
                  onCheckedChange={checked => void run(key, () => actions.setItemChecked(list.id, item.id, checked === true))}
                />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-base font-semibold">{item.name}</span>
                  {item.desiredUnitPriceCents != null && (
                    <span className="mt-1 block text-sm tabular-nums text-muted-foreground">
                      <span className="sr-only">Preço de referência </span>
                      {formatCurrency(item.desiredUnitPriceCents)} por un.
                    </span>
                  )}
                </span>
                {!item.checked && (
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{item.plannedQuantity ?? quantity} un.</span>
                )}
              </Label>
              {item.checked && (
                <div className="flex shrink-0 items-center gap-2">
                  <Input
                    id={quantityKey}
                    className="w-16 bg-card px-2 tabular-nums"
                    aria-label={`Quantidade comprada de ${item.name}`}
                    aria-invalid={!!errors[quantityKey]}
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={quantity}
                    onBlur={event => {
                      const value = Number(event.currentTarget.value)
                      if (value !== quantity || errors[quantityKey]) {
                        void run(quantityKey, () => actions.setPurchasedQuantity(list.id, item.id, value))
                      }
                    }}
                  />
                  <Label htmlFor={quantityKey} className="text-muted-foreground">un.</Label>
                </div>
              )}
            </div>
            {(errors[key] || errors[quantityKey]) && (
              <div className="px-4 pb-3"><InlineError message={errors[key] || errors[quantityKey]} /></div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function readDetails(data: FormData, itemId: string) {
  return {
    quantity: Number(data.get(`quantity-${itemId}`)),
    unitPriceCents: parsePrice(String(data.get(`price-${itemId}`) ?? "")),
  }
}

export function Review({ list, actions, run, pending, errors }: FlowProps) {
  function saveItem(form: HTMLFormElement | null, item: ShoppingItem) {
    if (!form) return
    const data = new FormData(form)
    const key = `receipt-${item.id}`
    const unchanged = Number(data.get(`quantity-${item.id}`)) === item.purchasedQuantity
      && data.get(`price-${item.id}`) === priceForInput(item.unitPriceCents)
    if (unchanged && !errors[key]) return
    void run(key, () => {
      const details = readDetails(data, item.id)
      return actions.savePurchaseDetails(list.id, item.id, details)
    })
  }

  function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run("flow", () => {
      const receipt = Object.fromEntries(
        list.items.filter(item => item.checked).map(item => [item.id, readDetails(data, item.id)]),
      )
      return actions.complete(list.id, receipt)
    })
  }

  return (
    <form id={reviewFormId} onSubmit={complete}>
      <ul className={itemList} aria-label="Itens da revisão">
        {list.items.map(item => {
          const checkKey = `check-${item.id}`
          const checkboxId = `review-${item.id}`
          const qtyId = `quantity-${item.id}`
          const priceId = `price-${item.id}`
          const subtotal = getItemSubtotal(item)
          return (
            <li key={item.id} className={cn(panel, "p-4 sm:p-5")}>
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <p className="min-w-0 break-words pt-2 font-semibold">{item.name}</p>
                <Label htmlFor={checkboxId} className="flex min-h-10 cursor-pointer items-center gap-2 pr-1">
                  <Checkbox
                    id={checkboxId}
                    aria-label={`${item.name} comprado`}
                    checked={item.checked}
                    disabled={!!pending[checkKey]}
                    onCheckedChange={checked => void run(checkKey, () => actions.setItemChecked(list.id, item.id, checked === true))}
                  />
                  Comprado
                </Label>
              </div>
              {item.checked && (
                <>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_5.25rem] gap-3">
                    <div className={fieldGroup}>
                      <Label htmlFor={priceId}>Preço por un.</Label>
                      <PriceInput
                        id={priceId}
                        name={priceId}
                        aria-label={`Preço unitário de ${item.name}`}
                        defaultValue={priceForInput(item.unitPriceCents)}
                        onBlur={event => saveItem(event.currentTarget.form, item)}
                      />
                    </div>
                    <div className={fieldGroup}>
                      <Label htmlFor={qtyId}>Un.</Label>
                      <Input
                        id={qtyId}
                        name={qtyId}
                        aria-label={`Quantidade comprada de ${item.name}`}
                        type="number"
                        min="1"
                        step="1"
                        required
                        defaultValue={item.purchasedQuantity ?? 1}
                        onBlur={event => saveItem(event.currentTarget.form, item)}
                      />
                    </div>
                  </div>
                  {subtotal !== null && (item.purchasedQuantity ?? 0) > 1 && (
                    <p className="mt-3 text-right text-sm text-muted-foreground">
                      Subtotal <span className="ml-1 font-semibold tabular-nums text-foreground">{formatCurrency(subtotal)}</span>
                    </p>
                  )}
                </>
              )}
              <InlineError message={errors[checkKey] || errors[`receipt-${item.id}`]} />
            </li>
          )
        })}
      </ul>
    </form>
  )
}

export function Completed({ list }: { list: ShoppingList }) {
  return (
    <ul className={itemList} aria-label="Produtos da compra concluída">
      {list.items.map(item => {
        const subtotal = getItemSubtotal(item)
        return (
          <li key={item.id} className={cn(panel, "flex items-start justify-between gap-3.5 p-4 sm:px-5")}>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {item.checked && <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-primary" />}
                <span className="break-words font-semibold">{item.name}</span>
              </div>
              {item.checked && item.unitPriceCents !== null ? (
                <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                  {item.purchasedQuantity} un. · {formatCurrency(item.unitPriceCents)} por un.
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Não comprado</p>
              )}
            </div>
            {subtotal !== null && (item.purchasedQuantity ?? 0) > 1 && (
              <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(subtotal)}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function PurchaseSummary({ list, actions, run, errors, pending, onResumeShopping }: FlowProps & {
  onResumeShopping?: () => void
}) {
  const { totalCents, pendingCount, unboughtCount } = getPurchaseTotals(list)
  const totalItems = list.items.length
  const checkedCount = totalItems - unboughtCount
  const busy = Object.values(pending).some(Boolean)
  const checking = Object.entries(pending).some(([key, count]) => key.startsWith("check-") && count > 0)
  const flow = (action: (id: string) => Promise<ShoppingList>) => void run("flow", () => action(list.id))

  if (list.status === "planning" || list.status === "shopping") {
    const shopping = list.status === "shopping" && !onResumeShopping
    const nextLabel = onResumeShopping ? "Continuar compra" : shopping ? "Revisar compra" : "Iniciar compra"
    const listCount = totalItems === 1 ? "1 produto" : `${totalItems} produtos`
    return (
      <aside className={cn(panel, "p-4 sm:p-5 lg:sticky lg:top-6")}>
        <p className="text-sm font-medium text-muted-foreground">{shopping ? "No carrinho" : "Na lista"}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {shopping ? `${checkedCount} de ${totalItems}` : listCount}
        </p>
        {shopping && <progress className="mt-4 block h-1.5 w-full accent-primary" value={checkedCount} max={totalItems} aria-label="Itens comprados" />}
        {totalItems > 0 && <EstimatedTotal list={list} />}
        <Button
          className="mt-5 w-full"
          disabled={!!pending.flow || !!pending.add || totalItems === 0}
          onClick={onResumeShopping ?? (() => flow(shopping ? actions.startReview : actions.startShopping))}
        >
          {nextLabel}
        </Button>
        <InlineError message={errors.flow} />
      </aside>
    )
  }

  const reviewing = list.status === "review"
  return (
    <aside className={cn(panel, "p-4 sm:p-5 lg:sticky lg:top-6")}>
      <p className="text-sm font-medium text-muted-foreground">
        {pendingCount ? "Total parcial" : "Total da compra"}
      </p>
      <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{formatCurrency(totalCents)}</p>
      {pendingCount > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          {pendingCount === 1 ? "1 item sem preço" : `${pendingCount} itens sem preço`}
        </p>
      )}
      {reviewing && unboughtCount > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          {unboughtCount === 1 ? "1 item não comprado" : `${unboughtCount} itens não comprados`}
        </p>
      )}
      {reviewing ? (
        <Button type="submit" form={reviewFormId} className="mt-5 w-full" disabled={!!pending.flow || checking}>
          Concluir compra
        </Button>
      ) : (
        <Button variant="outline" className="mt-5 w-full" disabled={busy} onClick={() => void run("flow", actions.newList)}>
          <Plus aria-hidden="true" />
          Nova lista
        </Button>
      )}
      <InlineError message={errors.flow} />
    </aside>
  )
}

function EstimatedTotal({ list }: { list: ShoppingList }) {
  const { totalCents, pendingCount } = getEstimatedTotals(list)
  return (
    <div className="mt-5 border-t border-border pt-4" aria-live="polite">
      <p className="text-sm font-medium text-muted-foreground">
        {pendingCount ? "Estimativa parcial" : "Total estimado"}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{formatCurrency(totalCents)}</p>
      {pendingCount > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">
          {pendingCount === 1 ? "1 item sem preço" : `${pendingCount} itens sem preço`}
        </p>
      )}
    </div>
  )
}
