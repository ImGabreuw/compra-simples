import { ClipboardList, Plus, Trash2 } from "lucide-react"
import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from "react"
import type { Analytics, ReviewBlocker } from "../../application/analytics.ts"
import type { ShoppingListActions } from "../../application/shopping-list-actions.ts"
import {
  getEstimatedItemSubtotal,
  getEstimatedTotals,
  getItemSubtotal,
  getPurchaseTotals,
  ShoppingListError,
  type PurchaseDetails,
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
  analytics: Analytics
  run: (key: string, action: () => Promise<ShoppingList>) => Promise<boolean>
  pending: Record<string, number>
  errors: Record<string, string>
}

const panel = "rounded-xl border border-border bg-card"
const receiptPanel = cn(panel, "w-full px-4 sm:px-6")
const receiptItems = "divide-y divide-dashed divide-border border-b border-dashed border-border"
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
  const canRemoveItems = list.status === "planning"
  const newQuantityEdited = useRef(false)
  const editedQuantities = useRef(new Set<string>())

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get("name"))
    const quantity = Number(data.get("quantity"))
    const desiredPrice = String(data.get("desired-price"))
    const quantitySource = !newQuantityEdited.current && quantity === 1 ? "default" : "entered"
    if (await run("add", () => actions.addItem(list.id, name, quantity, parsePrice(desiredPrice), quantitySource))) {
      form.reset()
      newQuantityEdited.current = false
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
            <Input
              id="product-quantity" name="quantity" type="number" min="1" step="1" defaultValue="1" required
              onChange={() => { newQuantityEdited.current = true }}
            />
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
                  {canRemoveItems && (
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
                  {item.checked && (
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
                    <Label htmlFor={quantityKey}>Un.</Label>
                    <Input
                      id={quantityKey}
                      aria-label={`Quantidade na lista de ${item.name}`}
                      aria-invalid={!!errors[key]}
                      type="number"
                      min="1"
                      step="1"
                      defaultValue={item.plannedQuantity ?? item.purchasedQuantity ?? 1}
                      onChange={() => editedQuantities.current.add(item.id)}
                      onBlur={event => {
                        const quantity = Number(event.currentTarget.value)
                        const edited = editedQuantities.current.delete(item.id)
                        if (quantity !== (item.plannedQuantity ?? item.purchasedQuantity ?? 1)
                          || (edited && item.plannedQuantitySource !== "entered") || errors[key]) {
                          void run(key, () => actions.setPlannedQuantity(list.id, item.id, quantity))
                        }
                      }}
                    />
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
        const id = `shopping-${item.id}`
        const quantity = (item.checked ? item.purchasedQuantity : item.plannedQuantity)
          ?? item.plannedQuantity ?? item.purchasedQuantity ?? 1
        return (
          <li key={item.id} className={panel}>
            <Label htmlFor={id} className="flex min-h-17 cursor-pointer items-center gap-3.5 px-4 py-3.5 sm:px-5">
              <Checkbox
                id={id}
                className="data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background dark:data-[state=checked]:bg-foreground"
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
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{quantity} un.</span>
            </Label>
            {errors[key] && <div className="px-4 pb-3"><InlineError message={errors[key]} /></div>}
          </li>
        )
      })}
    </ul>
  )
}

function readDetails(data: FormData, itemId: string, priceEntered = false): PurchaseDetails {
  const quantity = Number(data.get(`quantity-${itemId}`))
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new ShoppingListError("Informe uma quantidade inteira maior que zero.")
  }
  return {
    quantity,
    unitPriceCents: parsePrice(String(data.get(`price-${itemId}`) ?? "")),
    priceEntered,
  }
}

export function Review({ list, actions, analytics, run, pending, errors }: FlowProps) {
  const [drafts, setDrafts] = useState<Record<string, PurchaseDetails | null>>({})
  const editedPrices = useRef(new Set<string>())
  const visibleBlockers = useRef(new Set<ReviewBlocker>())
  const items = list.items.map(item => {
    const draft = drafts[item.id]
    if (!item.checked || draft === undefined) return item
    return { ...item, purchasedQuantity: draft?.quantity ?? null, unitPriceCents: draft?.unitPriceCents ?? null }
  })
  const checkedCount = items.filter(item => item.checked).length
  const unboughtCount = items.length - checkedCount
  const hasInvalidItem = items.some(item => item.checked && drafts[item.id] === null)
  const checking = Object.entries(pending).some(([key, count]) => key.startsWith("check-") && count > 0)
  let totals
  let totalError
  try {
    totals = getPurchaseTotals({ ...list, items })
  } catch (error) {
    if (!(error instanceof ShoppingListError)) throw error
    totalError = error.message
  }

  const missingPrices = totals?.pendingCount ?? 0
  const waitingForItems = checkedCount === 0
  const canComplete = !waitingForItems && !missingPrices && !totalError && !checking && !pending.flow
  const invalidDetails = Boolean(hasInvalidItem || totalError)
  const missingPriceShown = missingPrices > 0 && !hasInvalidItem

  useEffect(() => {
    const next = new Set<ReviewBlocker>()
    if (waitingForItems) next.add("nothing_marked")
    if (invalidDetails) next.add("invalid_details")
    if (missingPriceShown) next.add("missing_price")
    for (const reason of next) {
      if (!visibleBlockers.current.has(reason)) analytics.track({ name: "review_blocker_shown", reason })
    }
    visibleBlockers.current = next
  }, [analytics, invalidDetails, missingPriceShown, waitingForItems])

  function previewItem(form: HTMLFormElement | null, itemId: string) {
    if (!form) return
    let details
    try {
      details = readDetails(new FormData(form), itemId)
    } catch (error) {
      if (!(error instanceof ShoppingListError)) throw error
      details = null
    }
    setDrafts(current => ({ ...current, [itemId]: details }))
  }

  function saveItem(form: HTMLFormElement | null, item: ShoppingItem) {
    if (!form) return
    const data = new FormData(form)
    const key = `receipt-${item.id}`
    const priceEntered = editedPrices.current.has(item.id)
    const unchanged = Number(data.get(`quantity-${item.id}`)) === item.purchasedQuantity
      && data.get(`price-${item.id}`) === priceForInput(item.unitPriceCents)
      && (!priceEntered || item.unitPriceCents === null || item.unitPriceSource === "entered")
    if (unchanged && !errors[key]) return
    void run(key, () => actions.savePurchaseDetails(list.id, item.id, readDetails(data, item.id, priceEntered)))
  }

  async function toggleItem(item: ShoppingItem, checked: boolean) {
    const saved = await run(`check-${item.id}`, () => actions.setItemChecked(list.id, item.id, checked))
    if (saved && !checked) {
      editedPrices.current.delete(item.id)
      setDrafts(current => {
        const next = { ...current }
        delete next[item.id]
        return next
      })
    }
  }

  function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canComplete) return
    const data = new FormData(event.currentTarget)
    void run("flow", () => {
      const receipt = Object.fromEntries(
        list.items.filter(item => item.checked).map(item => [item.id, readDetails(data, item.id, editedPrices.current.has(item.id))]),
      )
      return actions.complete(list.id, receipt)
    })
  }

  return (
    <form className={receiptPanel} onSubmit={complete}>
      <p className="py-4 text-base text-muted-foreground">Confira os preços e as unidades.</p>
      <ul className={cn(receiptItems, "border-t")} aria-label="Itens da revisão">
        {items.map((item, index) => {
          const savedItem = list.items[index]
          const checkKey = `check-${item.id}`
          const receiptKey = `receipt-${item.id}`
          const checkboxId = `review-${item.id}`
          const qtyId = `quantity-${item.id}`
          const priceId = `price-${item.id}`
          const subtotal = getItemSubtotal(item)
          return (
            <li key={item.id} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words pt-2 font-semibold">{item.name}</p>
                <Label
                  htmlFor={checkboxId}
                  className={cn(
                    "flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3",
                    item.checked ? "border-primary/20 bg-accent text-accent-foreground" : "border-border text-muted-foreground",
                  )}
                >
                  <Checkbox
                    id={checkboxId}
                    className="size-5 rounded-md bg-card"
                    aria-label={`${item.name} comprado`}
                    checked={item.checked}
                    disabled={!!pending[checkKey] || !!pending.flow}
                    onCheckedChange={checked => void toggleItem(item, checked === true)}
                  />
                  {item.checked ? "Comprado" : "Não comprado"}
                </Label>
              </div>
              {item.checked && (
                <div className="mt-2 grid grid-cols-[minmax(0,1.15fr)_3.25rem_minmax(0,1fr)] items-end gap-2 sm:grid-cols-[minmax(0,18rem)_5.25rem_minmax(0,12rem)] sm:gap-3">
                  <div className={fieldGroup}>
                    <Label htmlFor={priceId}>Preço por un.</Label>
                    <PriceInput
                      id={priceId}
                      name={priceId}
                      className="px-2 sm:px-3"
                      aria-label={`Preço unitário de ${item.name}`}
                      defaultValue={priceForInput(savedItem.unitPriceCents)}
                      required
                      onChange={event => {
                        editedPrices.current.add(item.id)
                        previewItem(event.currentTarget.form, item.id)
                      }}
                      onBlur={event => saveItem(event.currentTarget.form, savedItem)}
                    />
                  </div>
                  <div className={fieldGroup}>
                    <Label htmlFor={qtyId}>Un.</Label>
                    <Input
                      id={qtyId}
                      name={qtyId}
                      className="px-2 sm:px-3"
                      aria-label={`Quantidade comprada de ${item.name}`}
                      type="number"
                      min="1"
                      step="1"
                      required
                      defaultValue={savedItem.purchasedQuantity ?? 1}
                      onChange={event => previewItem(event.currentTarget.form, item.id)}
                      onBlur={event => saveItem(event.currentTarget.form, savedItem)}
                    />
                  </div>
                  {subtotal !== null && Number.isSafeInteger(subtotal) && (
                    <dl className={cn(fieldGroup, "min-w-0 text-right")}>
                      <dt className="text-sm leading-none font-medium">Total</dt>
                      <dd className="grid min-h-11 content-center break-all rounded-md bg-muted px-2 py-1 font-semibold tabular-nums sm:px-3 sm:text-lg">
                        {formatCurrency(subtotal)}
                      </dd>
                    </dl>
                  )}
                </div>
              )}
              <InlineError message={errors[checkKey] || (item.checked ? errors[receiptKey] : undefined)} />
            </li>
          )
        })}
      </ul>
      <div className="py-4 sm:py-5">
        <div>
          {totals && checkedCount > 0 && (
            <ReceiptTotal totalCents={totals.totalCents} label={missingPrices ? "Total parcial" : "Total da compra"} />
          )}
          {unboughtCount > 0 && checkedCount > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {unboughtCount === 1 ? "1 item não comprado" : `${unboughtCount} itens não comprados`}
            </p>
          )}
          <div id="review-completion-status" className="text-base text-muted-foreground" aria-live="polite">
            {waitingForItems && <p>Marque pelo menos um item para concluir.</p>}
            {missingPrices > 0 && !hasInvalidItem && (
              <p className="mt-2">{missingPrices === 1 ? "1 item sem preço" : `${missingPrices} itens sem preço`}</p>
            )}
            {hasInvalidItem && <p className="mt-2">Confira os preços ou as quantidades dos itens marcados.</p>}
            {totalError && <p>{totalError}</p>}
          </div>
        </div>
        <Button type="submit" className="mt-4 w-full" disabled={!canComplete} aria-describedby="review-completion-status">
          Concluir compra
        </Button>
        <InlineError message={errors.flow} />
      </div>
    </form>
  )
}

function ReceiptTotal({ totalCents, label }: { totalCents: number; label: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <p className="font-medium">{label}</p>
      <p className="break-all text-2xl font-semibold tabular-nums">{formatCurrency(totalCents)}</p>
    </div>
  )
}

export function ReadOnlyReview({ list, date }: { list: ShoppingList; date?: number }) {
  const items = list.archived ? list.items : list.items.filter(item => item.checked)
  const estimated = list.archived && !items.some(item => item.checked)
  const { totalCents, pendingCount } = estimated ? getEstimatedTotals(list) : getPurchaseTotals(list)
  const totalLabel = estimated
    ? pendingCount ? "Estimativa parcial" : "Total estimado"
    : pendingCount ? "Total parcial" : "Total da compra"
  const displayDate = date === undefined ? null : new Date(date)

  return (
    <div className={receiptPanel}>
      {displayDate && (
        <p className="border-b border-dashed border-border py-4 text-sm text-muted-foreground">
          <time dateTime={displayDate.toISOString()}>{displayDate.toLocaleDateString("pt-BR", { dateStyle: "short" })}</time>
        </p>
      )}
      {items.length ? (
        <ul className={receiptItems} aria-label="Produtos da lista">
          {items.map(item => {
            const price = item.checked ? item.unitPriceCents : item.desiredUnitPriceCents
            const quantity = item.checked ? item.purchasedQuantity : item.plannedQuantity
            const subtotal = estimated ? getEstimatedItemSubtotal(item) : getItemSubtotal(item)

            return (
              <li key={item.id} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{item.name}</p>
                  {list.archived && !estimated && !item.checked && (
                    <p className="text-sm text-muted-foreground">Não comprado</p>
                  )}
                </div>
                <dl className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-1 text-sm tabular-nums">
                  {price != null && (
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">{item.checked ? "Preço por un." : "Preço de referência"}</dt>
                      <dd className="break-all">{formatCurrency(price)}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-muted-foreground">Un.</dt>
                    <dd>{quantity ?? 1}</dd>
                  </div>
                  {subtotal !== null && (
                    <div className="ml-auto min-w-0 text-right">
                      <dt className="text-muted-foreground">Total</dt>
                      <dd className="break-all font-semibold">{formatCurrency(subtotal)}</dd>
                    </div>
                  )}
                </dl>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="border-b border-dashed border-border py-4 text-muted-foreground">{list.archived ? "Lista vazia" : "Nenhum item comprado."}</p>
      )}
      {items.length > 0 && <div className="py-4 sm:py-5"><ReceiptTotal totalCents={totalCents} label={totalLabel} /></div>}
    </div>
  )
}

export function PurchaseSummary({ list, actions, run, errors, pending, onResumeShopping }: FlowProps & {
  onResumeShopping?: () => void
}) {
  const { unboughtCount } = getPurchaseTotals(list)
  const totalItems = list.items.length
  const checkedCount = totalItems - unboughtCount
  const flow = (action: (id: string) => Promise<ShoppingList>) => void run("flow", () => action(list.id))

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
      {!shopping && totalItems > 0 && <EstimatedTotal list={list} />}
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
