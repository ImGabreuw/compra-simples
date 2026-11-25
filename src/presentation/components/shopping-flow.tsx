import { ArrowRight, Check, ClipboardList, Plus, ReceiptText, ShoppingCart, Trash2, Wallet } from "lucide-react"
import { AlertDialog } from "radix-ui"
import { useCallback, useEffect, useRef, useState, type ComponentProps, type FormEvent } from "react"
import type { Analytics, ProductNameSource, ReviewBlocker } from "../../application/analytics.ts"
import type { ProductSuggestionIndex } from "../../application/product-suggestions.ts"
import type { ShoppingListActions } from "../../application/shopping-list-actions.ts"
import {
  getEstimatedItemSubtotal,
  getEstimatedTotals,
  getItemSubtotal,
  getPurchaseTotals,
  ShoppingListError,
  type ItemUnit,
  type PurchaseDetails,
  type ShoppingItem,
  type ShoppingList,
} from "../../domain/shopping-list.ts"
import { formatCurrency, formatItemQuantity, formatPricePerKilogram, parsePrice, parseQuantity, priceForInput, quantityForInput } from "../lib/amount.ts"
import { cn } from "../lib/utils.ts"
import { ProductNameInput } from "./product-name-input.tsx"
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
const emptySuggestions: ProductSuggestionIndex = []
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

function QuantityInput({ unit, defaultQuantity, ...props }: ComponentProps<typeof Input> & {
  unit: ItemUnit
  defaultQuantity?: number
}) {
  return (
    <Input
      {...props}
      type="text"
      inputMode={unit === "kg" ? "decimal" : "numeric"}
      placeholder={unit === "kg" ? "0,1" : undefined}
      defaultValue={defaultQuantity === undefined ? "" : quantityForInput(defaultQuantity, unit)}
    />
  )
}

function AddProductForm({ list, actions, analytics, run, pending, errors, datasetRevision }: FlowProps & { datasetRevision: number }) {
  const [unit, setUnit] = useState<ItemUnit>("un")
  const [productName, setProductName] = useState<{ value: string; source: ProductNameSource }>({ value: "", source: "typed" })
  const [suggestions, setSuggestions] = useState<{ index: ProductSuggestionIndex; revision: number }>()
  const suggestionsAvailable = useRef(false)
  const newQuantityEdited = useRef(false)
  const onSuggestionsShown = useCallback(() => { suggestionsAvailable.current = true }, [])

  useEffect(() => {
    let request = 0
    function load() {
      const current = ++request
      void actions.loadProductSuggestions().then(
        index => { if (current === request) setSuggestions({ index, revision: datasetRevision }) },
        () => { if (current === request) setSuggestions(undefined) },
      )
    }
    function refreshVisible() {
      if (document.visibilityState === "visible") load()
    }
    load()
    window.addEventListener("focus", refreshVisible)
    document.addEventListener("visibilitychange", refreshVisible)
    return () => {
      request++
      window.removeEventListener("focus", refreshVisible)
      document.removeEventListener("visibilitychange", refreshVisible)
    }
  }, [actions, datasetRevision])

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = productName.value
    const nameEvent = { name: "product_name_submitted", source: productName.source, suggestionsAvailable: suggestionsAvailable.current } as const
    const quantityText = String(data.get("quantity") ?? "")
    const desiredPrice = String(data.get("desired-price"))
    if (await run("add", () => {
      const quantity = parseQuantity(quantityText, unit)
      const quantitySource = unit === "un" && !newQuantityEdited.current && quantity === 1 ? "default" : "entered"
      return actions.addItem(list.id, name, quantity, parsePrice(desiredPrice), quantitySource, unit)
    })) {
      analytics.track(nameEvent)
      form.reset()
      setProductName({ value: "", source: "typed" })
      setUnit("un")
      suggestionsAvailable.current = false
      newQuantityEdited.current = false
      form.querySelector<HTMLInputElement>("#product-name")?.focus()
    }
  }

  return (
    <form onSubmit={addItem} className="item-composer surface p-4 sm:p-5">
      <h2 className="mb-4 text-base font-semibold tracking-tight">Adicionar produto</h2>
      <div className="composer-fields">
        <div className={cn(fieldGroup, "composer-product")}>
          <Label htmlFor="product-name">Produto</Label>
          <ProductNameInput value={productName.value}
            index={suggestions?.revision === datasetRevision ? suggestions.index : emptySuggestions}
            onChange={(value, source) => setProductName({ value, source })}
            onSuggestionsShown={onSuggestionsShown} />
        </div>
        <div className={fieldGroup}>
          <Label htmlFor="desired-price" className="flex-wrap gap-x-1.5 gap-y-0.5">
            Preço <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
          </Label>
          <PriceInput key={unit} id="desired-price" name="desired-price"
            aria-describedby={unit === "kg" ? "portion-price-help" : undefined} />
        </div>
        <div className={fieldGroup}>
          <Label htmlFor="product-quantity">{unit === "kg" ? "Peso" : "Quantidade"}</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
            <QuantityInput
              key={unit} id="product-quantity" name="quantity" unit={unit}
              className="px-2"
              defaultQuantity={unit === "un" ? 1 : undefined} required
              onChange={() => { newQuantityEdited.current = true }}
            />
            <select
              aria-label="Unidade de medida" value={unit} disabled={!!pending.add}
              className="min-h-11 rounded-md border border-input bg-card px-1.5 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              onChange={event => {
                setUnit(event.currentTarget.value === "kg" ? "kg" : "un")
                newQuantityEdited.current = false
              }}
            >
              <option value="un">Un.</option>
              <option value="kg">kg</option>
            </select>
          </div>
        </div>
        <Button type="submit" disabled={!!pending.add} className="composer-submit">
          <Plus aria-hidden="true" />
          Adicionar
        </Button>
      </div>
      {unit === "kg" && <p id="portion-price-help" className="mt-2 text-xs text-muted-foreground">Informe o valor para o peso indicado.</p>}
      <InlineError message={errors.add} />
    </form>
  )
}

export function ListEditor(props: FlowProps & { datasetRevision: number }) {
  const { list, actions, run, pending, errors } = props
  const editedQuantities = useRef(new Set<string>())

  return (
    <div className="grid min-w-0 gap-5">
      <AddProductForm {...props} />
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
              const itemUnit = item.quantityUnit ?? "un"
              const planned = item.plannedQuantity ?? item.purchasedQuantity ?? 1
              const pricePerKg = itemUnit === "kg" ? formatPricePerKilogram(item.desiredUnitPriceCents, item.plannedQuantity) : null
              return (
                <li key={item.id} className="px-4 pt-2 pb-4 sm:px-5">
                  <div className="flex min-h-11 items-center gap-3">
                    <p className="min-w-0 flex-1 break-words font-semibold">{item.name}</p>
                    <Button
                      size="icon" variant="ghost"
                      className="-mr-2 self-start text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Remover ${item.name}`} title="Remover produto" disabled={!!pending[key]}
                      onClick={() => void run(key, () => actions.removeItem(list.id, item.id))}
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </Button>
                  </div>
                  <div className={cn(
                    "grid items-end gap-3",
                    itemUnit === "kg" ? "grid-cols-[minmax(0,1fr)_5.5rem] sm:grid-cols-[minmax(0,11rem)_5.5rem_minmax(0,1fr)]"
                      : "grid-cols-[minmax(0,1fr)_4.5rem] sm:grid-cols-[minmax(0,11rem)_5rem_minmax(0,1fr)]",
                  )}>
                    <div className={fieldGroup}>
                      <Label htmlFor={priceKey}>{itemUnit === "kg" ? "Preço total" : "Preço"}</Label>
                      <PriceInput
                        id={priceKey}
                        aria-label={`${itemUnit === "kg" ? "Preço total" : "Preço desejado por unidade"} de ${item.name}`}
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
                      <Label htmlFor={quantityKey}>{itemUnit === "kg" ? "Peso (kg)" : "Un."}</Label>
                      <QuantityInput
                        id={quantityKey} unit={itemUnit}
                        aria-label={`${itemUnit === "kg" ? "Peso em kg" : "Quantidade na lista"} de ${item.name}`}
                        aria-invalid={!!errors[key]}
                        defaultQuantity={planned}
                        onChange={() => editedQuantities.current.add(item.id)}
                        onBlur={event => {
                          const field = event.currentTarget
                          const value = field.value
                          const edited = editedQuantities.current.delete(item.id)
                          if (value !== quantityForInput(planned, itemUnit)
                            || (edited && item.plannedQuantitySource !== "entered") || errors[key]) {
                            void run(key, () => {
                              const quantity = parseQuantity(value, itemUnit)
                              field.value = quantityForInput(quantity, itemUnit)
                              return actions.setPlannedQuantity(list.id, item.id, quantity)
                            })
                          }
                        }}
                      />
                    </div>
                    {pricePerKg && (
                      <p className="col-span-2 text-right text-sm font-semibold break-words tabular-nums sm:col-span-1 sm:self-center">{pricePerKg}</p>
                    )}
                    {itemUnit === "un" && estimatedSubtotal !== null && (item.plannedQuantity ?? 0) > 1 && (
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
          const itemUnit = item.quantityUnit ?? "un"
          const price = itemUnit === "kg" ? formatPricePerKilogram(item.desiredUnitPriceCents, item.plannedQuantity)
            : item.desiredUnitPriceCents == null ? null : `${formatCurrency(item.desiredUnitPriceCents)} por un.`
          return (
            <li key={item.id}>
              <Label htmlFor={id} className="flex min-h-[4.5rem] cursor-pointer items-center gap-3.5 px-4 py-3.5 hover:bg-muted/65 sm:px-5">
                <Checkbox
                  id={id} className={neutralCheck} aria-label={item.name} checked={item.checked} disabled={!!pending[key]}
                  aria-describedby={price === null ? `${id}-units` : `${id}-units ${id}-price`}
                  onCheckedChange={checked => void run(key, () => actions.setItemChecked(list.id, item.id, checked === true))}
                />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-base leading-snug font-semibold break-words", item.checked && "text-muted-foreground line-through")}>{item.name}</span>
                  {price !== null && (
                    <span id={`${id}-price`} className="mt-1.5 block text-sm tabular-nums text-muted-foreground">
                      <span className="sr-only">Preço de referência </span>
                      {price}
                    </span>
                  )}
                </span>
                <span id={`${id}-units`} className="shrink-0 rounded-md bg-muted px-2 py-1.5 text-xs font-semibold tabular-nums text-muted-foreground">{formatItemQuantity(quantity, itemUnit)}</span>
              </Label>
              {errors[key] && <div className="px-4 pb-3"><InlineError message={errors[key]} /></div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function readDetails(data: FormData, item: ShoppingItem, priceEntered = false): PurchaseDetails {
  return {
    quantity: parseQuantity(String(data.get(`quantity-${item.id}`) ?? ""), item.quantityUnit ?? "un"),
    unitPriceCents: parsePrice(String(data.get(`price-${item.id}`) ?? "")),
    priceEntered,
  }
}

export function Review({ list, actions, analytics, run, pending, errors }: FlowProps) {
  const [drafts, setDrafts] = useState<Record<string, PurchaseDetails | null>>({})
  const [confirming, setConfirming] = useState(false)
  const receiptForm = useRef<HTMLFormElement>(null)
  const editedPrices = useRef(new Set<string>())
  const visibleBlockers = useRef(new Set<ReviewBlocker>())
  const items = list.items.map(item => {
    const draft = drafts[item.id]
    if (!item.checked || draft === undefined) return item
    return { ...item, purchasedQuantity: draft?.quantity ?? null, unitPriceCents: draft?.unitPriceCents ?? null }
  })
  const checkedCount = items.filter(item => item.checked).length
  const unboughtCount = items.length - checkedCount
  const missingPrices = items.filter(item => item.checked && drafts[item.id] !== null && item.unitPriceCents === null).length
  const checking = Object.entries(pending).some(([key, count]) => key.startsWith("check-") && count > 0)
  let totals
  let totalError
  try {
    totals = getPurchaseTotals({ ...list, items })
  } catch (error) {
    if (!(error instanceof ShoppingListError)) throw error
    totalError = error.message
  }

  const pendingDetails = totals?.pendingCount ?? 0
  const waitingForItems = checkedCount === 0
  const hasInvalidItem = pendingDetails > missingPrices
  const invalidDetails = hasInvalidItem || Boolean(totalError)
  const completionBlocked = waitingForItems || missingPrices > 0 || invalidDetails
  const completing = Boolean(pending.flow)
  const canComplete = !completionBlocked && !checking && !completing
  const missingPriceShown = missingPrices > 0
  const missingPriceMessage = missingPrices === 1 ? "1 item comprado está sem preço." : `${missingPrices} itens comprados estão sem preço.`
  const unboughtMessage = unboughtCount === 1 ? "1 item não comprado" : `${unboughtCount} itens não comprados`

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

  function previewItem(form: HTMLFormElement | null, item: ShoppingItem) {
    if (!form) return
    let details
    try {
      details = readDetails(new FormData(form), item)
    } catch (error) {
      if (!(error instanceof ShoppingListError)) throw error
      details = null
    }
    setDrafts(current => ({ ...current, [item.id]: details }))
  }

  function saveItem(form: HTMLFormElement | null, item: ShoppingItem) {
    if (!form) return
    const data = new FormData(form)
    const key = `receipt-${item.id}`
    const priceEntered = editedPrices.current.has(item.id)
    const unchanged = item.purchasedQuantity !== null
      && data.get(`quantity-${item.id}`) === quantityForInput(item.purchasedQuantity, item.quantityUnit ?? "un")
      && data.get(`price-${item.id}`) === priceForInput(item.unitPriceCents)
      && (!priceEntered || item.unitPriceCents === null || item.unitPriceSource === "entered")
    if (unchanged && !errors[key]) return
    void run(key, () => actions.savePurchaseDetails(list.id, item.id, readDetails(data, item, priceEntered)))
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

  async function complete() {
    if (!canComplete || !receiptForm.current) return
    const data = new FormData(receiptForm.current)
    const saved = await run("flow", () => {
      const receipt = Object.fromEntries(
        list.items.filter(item => item.checked).map(item => [item.id, readDetails(data, item, editedPrices.current.has(item.id))]),
      )
      return actions.complete(list.id, receipt)
    })
    if (saved) setConfirming(false)
  }

  return (
    <form ref={receiptForm} className="flow-grid" noValidate onSubmit={event => {
      event.preventDefault()
      if (!checking && !completing) setConfirming(true)
    }}>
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
            const itemUnit = item.quantityUnit ?? "un"
            const pricePerKg = itemUnit === "kg" ? formatPricePerKilogram(item.unitPriceCents, item.purchasedQuantity) : null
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
                  <div className={cn(
                    "mt-2 grid items-end gap-2 sm:gap-3",
                    itemUnit === "kg" ? "grid-cols-[minmax(0,1fr)_minmax(4.25rem,0.6fr)_minmax(0,1fr)]"
                      : "grid-cols-[minmax(0,1.12fr)_3.25rem_minmax(0,1fr)] min-[380px]:grid-cols-[minmax(0,1.12fr)_4rem_minmax(0,1fr)]",
                  )}>
                    <div className={fieldGroup}>
                      <Label htmlFor={priceId}>{itemUnit === "kg" ? "Preço total" : "Preço por un."}</Label>
                      <PriceInput
                        id={priceId} name={priceId} className="px-2 sm:px-3"
                        aria-label={`${itemUnit === "kg" ? "Preço total pago" : "Preço unitário"} de ${item.name}`} aria-invalid={item.unitPriceCents === null}
                        defaultValue={priceForInput(savedItem.unitPriceCents)} required
                        onChange={event => {
                          editedPrices.current.add(item.id)
                          previewItem(event.currentTarget.form, item)
                        }}
                        onBlur={event => saveItem(event.currentTarget.form, savedItem)}
                      />
                    </div>
                    <div className={fieldGroup}>
                      <Label htmlFor={qtyId}>{itemUnit === "kg" ? "Peso (kg)" : "Un."}</Label>
                      <QuantityInput
                        id={qtyId} name={qtyId} className="px-2 sm:px-3"
                        aria-label={`${itemUnit === "kg" ? "Peso comprado em kg" : "Quantidade comprada"} de ${item.name}`}
                        unit={itemUnit} required defaultQuantity={savedItem.purchasedQuantity ?? 1}
                        onChange={event => previewItem(event.currentTarget.form, item)}
                        onBlur={event => saveItem(event.currentTarget.form, savedItem)}
                      />
                    </div>
                    {subtotal !== null && Number.isSafeInteger(subtotal) && (
                      <dl className={cn(fieldGroup, "text-right")}>
                        <dt className="text-xs font-medium text-muted-foreground">{pricePerKg ? "Preço por kg" : "Total"}</dt>
                        <dd className="grid min-h-11 content-center rounded-lg bg-muted px-2 py-1 text-sm font-semibold break-all tabular-nums sm:px-3 sm:text-base">
                          {pricePerKg ?? formatCurrency(subtotal)}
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
            label={pendingDetails ? "Total parcial" : "Total da compra"}
            value={checkedCount > 0 && totals ? formatCurrency(totals.totalCents) : "—"}
          />
          {unboughtCount > 0 && checkedCount > 0 && (
            <p className="col-span-2 hidden text-sm text-muted-foreground lg:mt-3 lg:block">
              {unboughtMessage}
            </p>
          )}
          <AlertDialog.Root open={confirming} onOpenChange={open => { if (!completing) setConfirming(open) }}>
            <AlertDialog.Trigger asChild>
              <Button type="submit" disabled={checking || completing} aria-describedby="review-completion-status"
                className="min-h-12 lg:mt-5 lg:w-full">
                Concluir compra
                <Check aria-hidden="true" />
              </Button>
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="fixed inset-0 z-50 bg-foreground/45" />
              <AlertDialog.Content className="fixed inset-0 z-50 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-[26rem] overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl sm:p-6">
                <AlertDialog.Title className="text-lg font-semibold tracking-tight">
                  {completionBlocked ? "Confira a compra" : "Concluir compra?"}
                </AlertDialog.Title>
                <AlertDialog.Description asChild>
                  <div className="mt-2 grid gap-2 text-sm leading-6 text-muted-foreground">
                    {waitingForItems && <p>Marque pelo menos um item para concluir.</p>}
                    {missingPriceShown && <p>{missingPriceMessage} Informe o valor para concluir.</p>}
                    {hasInvalidItem && <p>Confira os preços e as quantidades dos itens marcados.</p>}
                    {totalError && <p>{totalError}</p>}
                    {unboughtCount > 0 && (
                      <p>{unboughtMessage} {unboughtCount === 1 ? "ficará" : "ficarão"} fora do cupom.</p>
                    )}
                    {!completionBlocked && totals && <p>Total da compra <strong className="text-foreground">{formatCurrency(totals.totalCents)}</strong></p>}
                  </div>
                </AlertDialog.Description>
                <InlineError message={errors.flow} />
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <AlertDialog.Cancel asChild>
                    <Button variant={completionBlocked ? "default" : "outline"} disabled={completing}>Voltar à revisão</Button>
                  </AlertDialog.Cancel>
                  {!completionBlocked && (
                    <Button disabled={!canComplete} onClick={() => void complete()}>
                      {completing ? "Salvando…" : "Confirmar compra"}
                    </Button>
                  )}
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
          <div id="review-completion-status" className="col-span-2 text-xs leading-5 text-muted-foreground empty:hidden lg:mt-3 lg:text-sm" aria-live="polite">
            {waitingForItems && <p>Marque pelo menos um item para concluir.</p>}
            {missingPriceShown && <p>{missingPrices === 1 ? "1 item sem preço" : `${missingPrices} itens sem preço`}</p>}
            {hasInvalidItem && <p>Confira os preços e as quantidades dos itens marcados.</p>}
            {totalError && <p>{totalError}</p>}
          </div>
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
            const itemUnit = item.quantityUnit ?? "un"
            const pricePerKg = itemUnit === "kg" ? formatPricePerKilogram(price, quantity) : null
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
                      <dt className="text-xs text-muted-foreground">{itemUnit === "kg" ? "Preço por kg" : "Preço por un."}</dt>
                      <dd className="break-all">{pricePerKg ?? formatCurrency(price)}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-muted-foreground">{itemUnit === "kg" ? "Peso" : "Un."}</dt>
                    <dd>{itemUnit === "kg" ? formatItemQuantity(quantity ?? 1, itemUnit) : quantity ?? 1}</dd>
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
