import { ArrowRight, Check, ClipboardList, Plus, ReceiptText, ShoppingCart, Trash2, Wallet } from "lucide-react"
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

import { EmptyState } from "./workspace.tsx"

const fieldGroup = "grid min-w-0 gap-1.5"
const neutralCheck = "data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-card"

export function InlineError({ message }: { message?: string }) {
  if (!message) return null
  return <p role="alert" className="mt-2 break-words text-sm leading-5 font-medium text-destructive">{message}</p>
}

function PriceInput({ onBlur, ...props }: ComponentProps<typeof Input>) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      placeholder="R$"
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
    <div className="grid min-w-0 gap-5">
      <form onSubmit={addItem} className="item-composer surface p-4 sm:p-5">
        <h2 className="mb-4 text-base font-semibold tracking-tight">Adicionar produto</h2>
        <div className="composer-fields">
          <div className={cn(fieldGroup, "composer-product")}>
            <Label htmlFor="product-name">Produto</Label>
            <Input id="product-name" name="name" placeholder="Ex. Ovos" required autoComplete="off" />
          </div>
          <div className={fieldGroup}>
            <Label htmlFor="desired-price" className="flex-wrap gap-x-1.5 gap-y-0.5">
              Preço por un. <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <PriceInput id="desired-price" name="desired-price" />
          </div>
          <div className={fieldGroup}>
            <Label htmlFor="product-quantity">Un.</Label>
            <Input
              id="product-quantity" name="quantity" type="number" min="1" step="1" defaultValue="1" required
              onChange={() => { newQuantityEdited.current = true }}
            />
          </div>
          <Button type="submit" disabled={!!pending.add} className="composer-submit">
            <Plus aria-hidden="true" />
            Adicionar
          </Button>
        </div>
        <InlineError message={errors.add} />
      </form>

      {list.items.length ? (
        <section className="surface" aria-labelledby="planned-products">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-5">
            <h2 id="planned-products" className="font-semibold tracking-tight">Produtos</h2>
            <span className="text-sm tabular-nums text-muted-foreground">{list.items.length === 1 ? "1 produto" : `${list.items.length} produtos`}</span>
          </div>
          <ul className="divide-y divide-border" aria-label="Produtos da lista">
            {list.items.map(item => {
              const key = `plan-${item.id}`
              const priceKey = `desired-price-${item.id}`
              const quantityKey = `planned-quantity-${item.id}`
              const estimatedSubtotal = getEstimatedItemSubtotal(item)
              return (
                <li key={item.id} className="px-4 pt-2 pb-4 sm:px-5">
                  <div className="flex min-h-11 items-center gap-3">
                    <p className="min-w-0 flex-1 break-words font-semibold">{item.name}</p>
                    {canRemoveItems && (
                      <Button
                        size="icon" variant="ghost" className="-mr-2 text-muted-foreground hover:text-destructive"
                        aria-label={`Remover ${item.name}`} disabled={!!pending[key]}
                        onClick={() => void run(key, () => actions.removeItem(list.id, item.id))}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                    {item.checked && <span className="text-sm font-medium text-muted-foreground">Comprado</span>}
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-end gap-3 sm:grid-cols-[minmax(0,11rem)_5rem_minmax(0,1fr)]">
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
                        id={quantityKey} type="number" min="1" step="1"
                        aria-label={`Quantidade na lista de ${item.name}`}
                        aria-invalid={!!errors[key]}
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
                    {estimatedSubtotal !== null && (item.plannedQuantity ?? 0) > 1 && (
                      <p className="col-span-2 text-right text-sm break-words text-muted-foreground sm:col-span-1 sm:self-center">
                        <span>Subtotal </span>
                        <span className="font-semibold tabular-nums text-foreground">{formatCurrency(estimatedSubtotal)}</span>
                      </p>
                    )}
                  </div>
                  <InlineError message={errors[key]} />
                  <InlineError message={errors[priceKey]} />
                </li>
              )
            })}
          </ul>
        </section>
      ) : (
        <EmptyState icon={ClipboardList} title="Sua lista está vazia" description="Adicione o primeiro produto para iniciar a compra." />
      )}
    </div>
  )
}

export function Shopping({ list, actions, run, pending, errors }: FlowProps) {
  return (
    <section className="surface" aria-labelledby="shopping-products">
      <div className="border-b border-border px-4 py-3.5 sm:px-5">
        <h2 id="shopping-products" className="font-semibold tracking-tight">Produtos</h2>
      </div>
      <ul className="divide-y divide-border" aria-label="Produtos da compra">
        {list.items.map(item => {
          const key = `check-${item.id}`
          const id = `shopping-${item.id}`
          const quantity = (item.checked ? item.purchasedQuantity : item.plannedQuantity)
            ?? item.plannedQuantity ?? item.purchasedQuantity ?? 1
          return (
            <li key={item.id}>
              <Label htmlFor={id} className="flex min-h-[4.5rem] cursor-pointer items-center gap-3.5 px-4 py-3.5 hover:bg-muted/65 sm:px-5">
                <Checkbox
                  id={id} className={neutralCheck} aria-label={item.name} checked={item.checked} disabled={!!pending[key]}
                  aria-describedby={item.desiredUnitPriceCents == null ? `${id}-units` : `${id}-units ${id}-price`}
                  onCheckedChange={checked => void run(key, () => actions.setItemChecked(list.id, item.id, checked === true))}
                />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-base leading-snug font-semibold break-words", item.checked && "text-muted-foreground line-through")}>{item.name}</span>
                  {item.desiredUnitPriceCents != null && (
                    <span id={`${id}-price`} className="mt-1.5 block text-sm tabular-nums text-muted-foreground">
                      <span className="sr-only">Preço de referência </span>
                      {formatCurrency(item.desiredUnitPriceCents)} por un.
                    </span>
                  )}
                </span>
                <span id={`${id}-units`} className="shrink-0 rounded-md bg-muted px-2 py-1.5 text-xs font-semibold tabular-nums text-muted-foreground">{quantity} un.</span>
              </Label>
              {errors[key] && <div className="px-4 pb-3"><InlineError message={errors[key]} /></div>}
            </li>
          )
        })}
      </ul>
    </section>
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
    <form className="flow-grid" onSubmit={complete}>
      <section className="surface" aria-labelledby="review-items">
        <div className="flex items-center gap-2 border-b border-dashed border-border px-4 py-3.5 sm:px-5">
          <ReceiptText aria-hidden="true" className="size-4 text-muted-foreground" />
          <h2 id="review-items" className="font-semibold tracking-tight">Itens da compra</h2>
        </div>
        <ul className="divide-y divide-dashed divide-border" aria-label="Itens da revisão">
          {items.map((item, index) => {
            const savedItem = list.items[index]
            const checkKey = `check-${item.id}`
            const receiptKey = `receipt-${item.id}`
            const checkboxId = `review-${item.id}`
            const qtyId = `quantity-${item.id}`
            const priceId = `price-${item.id}`
            const subtotal = getItemSubtotal(item)
            return (
              <li key={item.id} className="px-4 py-3.5 sm:px-5">
                <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 font-semibold break-words">{item.name}</p>
                  <Label
                    htmlFor={checkboxId}
                    className={cn(
                      "flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-xs hover:bg-muted",
                      item.checked ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <Checkbox
                      id={checkboxId} className={cn("size-5 rounded-md bg-card", neutralCheck)}
                      aria-label={`${item.name} comprado`} checked={item.checked}
                      disabled={!!pending[checkKey] || !!pending.flow}
                      onCheckedChange={checked => void toggleItem(item, checked === true)}
                    />
                    {item.checked ? "Comprado" : "Não comprado"}
                  </Label>
                </div>
                {item.checked && (
                  <div className="mt-2 grid grid-cols-[minmax(0,1.12fr)_3.25rem_minmax(0,1fr)] items-end gap-2 min-[380px]:grid-cols-[minmax(0,1.12fr)_4rem_minmax(0,1fr)] sm:gap-3">
                    <div className={fieldGroup}>
                      <Label htmlFor={priceId}>Preço por un.</Label>
                      <PriceInput
                        id={priceId} name={priceId} className="px-2 sm:px-3"
                        aria-label={`Preço unitário de ${item.name}`} aria-invalid={item.unitPriceCents === null}
                        defaultValue={priceForInput(savedItem.unitPriceCents)} required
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
                        id={qtyId} name={qtyId} className="px-2 sm:px-3"
                        aria-label={`Quantidade comprada de ${item.name}`} type="number" min="1" step="1" required
                        defaultValue={savedItem.purchasedQuantity ?? 1}
                        onChange={event => previewItem(event.currentTarget.form, item.id)}
                        onBlur={event => saveItem(event.currentTarget.form, savedItem)}
                      />
                    </div>
                    {subtotal !== null && Number.isSafeInteger(subtotal) && (
                      <dl className={cn(fieldGroup, "text-right")}>
                        <dt className="text-xs font-medium text-muted-foreground">Total</dt>
                        <dd className="grid min-h-11 content-center rounded-lg bg-muted px-2 py-1 text-sm font-semibold break-all tabular-nums sm:px-3 sm:text-base">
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
      </section>

      <aside className="checkout-panel">
        <div className="checkout-action lg:p-5">
          <SummaryValue
            icon={Wallet}
            label={missingPrices ? "Total parcial" : "Total da compra"}
            value={checkedCount > 0 && totals ? formatCurrency(totals.totalCents) : "—"}
          />
          {unboughtCount > 0 && checkedCount > 0 && (
            <p className="col-span-2 hidden text-sm text-muted-foreground lg:mt-3 lg:block">
              {unboughtCount === 1 ? "1 item não comprado" : `${unboughtCount} itens não comprados`}
            </p>
          )}
          <Button type="submit" disabled={!canComplete} aria-describedby="review-completion-status"
            className="min-h-12 lg:mt-5 lg:w-full">
            Concluir compra
            <Check aria-hidden="true" />
          </Button>
          <div id="review-completion-status" className="col-span-2 text-xs leading-5 text-muted-foreground empty:hidden lg:mt-3 lg:text-sm" aria-live="polite">
            {waitingForItems && <p>Marque pelo menos um item para concluir.</p>}
            {missingPrices > 0 && !hasInvalidItem && <p>{missingPrices === 1 ? "1 item sem preço" : `${missingPrices} itens sem preço`}</p>}
            {hasInvalidItem && <p>Confira os preços e as quantidades dos itens marcados.</p>}
            {totalError && <p>{totalError}</p>}
          </div>
          <div className="col-span-2 empty:hidden"><InlineError message={errors.flow} /></div>
        </div>
      </aside>
    </form>
  )
}

function SummaryValue({ icon: Icon, label, value, hint }: {
  icon: typeof Wallet
  label: string
  value: string
  hint?: string
}) {
  return (
    <div className="min-w-0" aria-live="polite">
      <span className="mb-4 hidden size-10 place-items-center rounded-xl border border-primary/15 bg-accent text-primary lg:grid">
        <Icon aria-hidden="true" className="size-[19px]" strokeWidth={1.8} />
      </span>
      <p className="text-xs leading-snug font-medium text-muted-foreground lg:text-sm">{label}</p>
      <p className="mt-0.5 text-lg leading-tight font-semibold tracking-[-0.045em] break-words tabular-nums [overflow-wrap:anywhere] lg:mt-1 lg:text-[1.8rem]">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground lg:mt-3 lg:text-sm">{hint}</p>}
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
    <section className="surface" aria-labelledby="receipt-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border px-4 py-4 sm:px-6">
        <h2 id="receipt-title" className="flex items-center gap-2 font-semibold tracking-tight">
          <ReceiptText aria-hidden="true" className="size-4 text-primary" />
          {list.archived ? "Produtos da lista" : "Cupom da compra"}
        </h2>
        {displayDate && (
          <time dateTime={displayDate.toISOString()} className="text-sm text-muted-foreground">
            {displayDate.toLocaleDateString("pt-BR", { dateStyle: "long" })}
          </time>
        )}
      </div>
      {items.length ? (
        <ul className="divide-y divide-dashed divide-border" aria-label="Produtos da lista">
          {items.map(item => {
            const price = item.checked ? item.unitPriceCents : item.desiredUnitPriceCents
            const quantity = item.checked ? item.purchasedQuantity : item.plannedQuantity
            const subtotal = estimated ? getEstimatedItemSubtotal(item) : getItemSubtotal(item)

            return (
              <li key={item.id} className="flex flex-col gap-2.5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{item.name}</p>
                  {list.archived && !estimated && !item.checked && <p className="text-sm text-muted-foreground">Não comprado</p>}
                </div>
                <dl className="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-1.5 text-sm tabular-nums">
                  {price != null && (
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">Preço por un.</dt>
                      <dd className="break-all">{formatCurrency(price)}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-muted-foreground">Un.</dt>
                    <dd>{quantity ?? 1}</dd>
                  </div>
                  {subtotal !== null && (
                    <div className="ml-auto min-w-0 text-right">
                      <dt className="text-xs text-muted-foreground">Total</dt>
                      <dd className="font-semibold break-all">{formatCurrency(subtotal)}</dd>
                    </div>
                  )}
                </dl>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="px-4 py-7 text-sm text-muted-foreground sm:px-6">{list.archived ? "Lista vazia" : "Nenhum item comprado."}</p>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-b-[1rem] border-t border-dashed border-border bg-muted/65 px-4 py-4 sm:px-6">
          <p className="text-sm font-medium">{totalLabel}</p>
          <p className="text-2xl font-semibold tracking-[-0.04em] break-all tabular-nums">{formatCurrency(totalCents)}</p>
        </div>
      )}
    </section>
  )
}

export function PurchaseSummary({ list, actions, run, errors, pending, onResumeShopping }: FlowProps & {
  onResumeShopping?: () => void
}) {
  const { unboughtCount } = getPurchaseTotals(list)
  const { totalCents, pendingCount } = getEstimatedTotals(list)
  const totalItems = list.items.length
  const checkedCount = totalItems - unboughtCount
  const shopping = list.status === "shopping" && !onResumeShopping
  const nextLabel = onResumeShopping ? "Continuar compra" : shopping ? "Revisar compra" : "Iniciar compra"

  return (
    <aside className="checkout-panel">
      <div className="checkout-action lg:p-5">
        <SummaryValue
          icon={shopping ? ShoppingCart : Wallet}
          label={shopping ? "No carrinho" : pendingCount > 0 && pendingCount < totalItems ? "Estimativa parcial" : "Total estimado"}
          value={shopping ? `${checkedCount} de ${totalItems} produtos` : pendingCount === totalItems && totalItems > 0 ? "—" : formatCurrency(totalCents)}
          hint={!shopping && pendingCount > 0
            ? pendingCount === 1 ? "1 item sem preço" : `${pendingCount} itens sem preço`
            : undefined}
        />
        {shopping && (
          <progress
            className="hidden h-1.5 w-full overflow-hidden rounded-full accent-primary lg:mt-4 lg:block"
            value={checkedCount} max={totalItems} aria-label="Itens no carrinho"
          />
        )}
        <Button
          className="min-h-12 lg:mt-5 lg:w-full"
          disabled={!!pending.flow || !!pending.add || totalItems === 0}
          onClick={onResumeShopping ?? (() => void run("flow", () => (
            shopping ? actions.startReview(list.id) : actions.startShopping(list.id)
          )))}
        >
          {nextLabel}
          <ArrowRight aria-hidden="true" />
        </Button>
        <div className="col-span-2 empty:hidden"><InlineError message={errors.flow} /></div>
      </div>
    </aside>
  )
}
