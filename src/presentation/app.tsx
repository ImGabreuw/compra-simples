import { ArchiveRestore, ArrowLeft, ArrowRight, FolderOpen, Plus, ShoppingBasket, WifiOff } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useRegisterSW } from "virtual:pwa-register/react"
import type { ShoppingListActions } from "../application/shopping-list-actions.ts"
import type { SavedShoppingList } from "../application/shopping-list-repository.ts"
import { ShoppingListError, type ShoppingList } from "../domain/shopping-list.ts"
import { InlineError, ListEditor, PurchaseReceipt, PurchaseSummary, Review, Shopping } from "./components/shopping-flow.tsx"
import { ArchivedList, SavedLists } from "./components/saved-lists.tsx"
import { Button } from "./components/ui/button.tsx"
import { cn } from "./lib/utils.ts"

const screen = {
  planning: { title: "Sua lista de compras", step: 0 },
  shopping: { title: "No supermercado", step: 1 },
  review: { title: "Revise a compra", step: 2 },
}

const steps = ["Lista", "Comprar", "Revisar"]

export function App({ actions }: { actions: ShoppingListActions }) {
  const [list, setList] = useState<ShoppingList | null>(null)
  const [showList, setShowList] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [viewedReceipt, setViewedReceipt] = useState<SavedShoppingList | null>(null)
  const [savedLists, setSavedLists] = useState<SavedShoppingList[] | null>(null)
  const [historyLoadError, setHistoryLoadError] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [pending, setPending] = useState<Record<string, number>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const heading = useRef<HTMLHeadingElement>(null)
  const {
    offlineReady: [offlineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  const loadList = useCallback(() => {
    setLoadError(false)
    void actions.open().then(setList, () => setLoadError(true))
  }, [actions])

  useEffect(() => { loadList() }, [loadList])

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return

    function checkForUpdate() {
      if (document.visibilityState !== "visible") return
      void navigator.serviceWorker.getRegistration()
        .then(registration => registration?.update())
        .catch(() => undefined)
    }

    window.addEventListener("focus", checkForUpdate)
    document.addEventListener("visibilitychange", checkForUpdate)
    const interval = window.setInterval(checkForUpdate, 60_000)
    return () => {
      window.removeEventListener("focus", checkForUpdate)
      document.removeEventListener("visibilitychange", checkForUpdate)
      window.clearInterval(interval)
    }
  }, [])

  function run(key: string, action: () => Promise<ShoppingList>, onSuccess: (list: ShoppingList) => void = setList) {
    setPending(current => ({ ...current, [key]: (current[key] ?? 0) + 1 }))
    setErrors(current => ({ ...current, [key]: "" }))
    const next = queue.current.then(async () => {
      try {
        onSuccess(await action())
        setErrors(current => ({ ...current, [key]: "" }))
        return true
      } catch (error) {
        const message = error instanceof ShoppingListError
          ? error.message
          : "Não foi possível salvar a alteração. Tente novamente."
        setErrors(current => ({ ...current, [key]: message }))
        return false
      } finally {
        setPending(current => ({ ...current, [key]: current[key] - 1 }))
      }
    })
    queue.current = next
    return next
  }

  const busy = Object.values(pending).some(Boolean)
  const localReady = offlineReady || !!navigator.serviceWorker?.controller
  const flowProps = list ? { list, actions, run, pending, errors } : null
  const editingShoppingList = list?.status === "shopping" && showList
  const viewingList = list?.status === "planning" || editingShoppingList
  const stage = list && !list.archived && list.status !== "completed" ? screen[viewingList ? "planning" : list.status] : null
  const receipt = viewedReceipt?.list ?? (list?.status === "completed" && !showHistory ? list : null)
  const fullWidth = showHistory || receipt !== null || list?.archived || list?.status === "review"

  useEffect(() => { heading.current?.focus() }, [list?.id, list?.status, list?.archived, stage?.step, showHistory, viewedReceipt])

  function loadHistory() {
    setSavedLists(null)
    setHistoryLoadError(false)
    setErrors(current => ({ ...current, history: "" }))
    void queue.current.then(actions.listSaved).then(setSavedLists, () => setHistoryLoadError(true))
  }

  function toggleHistory() {
    if (viewedReceipt) {
      setViewedReceipt(null)
      return
    }
    if (!showHistory) loadHistory()
    setShowHistory(!showHistory)
  }

  function switchList(action: () => Promise<ShoppingList>) {
    void run("history", action, selected => {
      setList(selected)
      setShowList(false)
      setShowHistory(false)
      setViewedReceipt(null)
      setErrors({})
    })
  }

  function archiveList(listId: string) {
    void run("history", () => actions.archive(listId), archived => {
      setList(current => current?.id === archived.id ? archived : current)
      setSavedLists(current => current?.map(entry => entry.list.id === archived.id ? { ...entry, list: archived } : entry) ?? null)
      heading.current?.focus()
    })
  }

  function openShoppingStep(showItems: boolean) {
    setShowList(showItems)
    if (list?.status === "review") {
      void run("flow", () => actions.resumeShopping(list.id))
    }
  }

  async function applyUpdate() {
    const registration = await navigator.serviceWorker.getRegistration()
    const waiting = registration?.waiting
    if (waiting && !navigator.serviceWorker.controller) {
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activated") window.location.reload()
      })
    }
    await updateServiceWorker(true)
  }

  return (
    <div className={cn("mx-auto min-h-screen w-full px-4 pb-10 sm:px-7 lg:px-10", !fullWidth && "max-w-5xl")}>
      <header className="flex min-h-21 flex-wrap items-center justify-between gap-3 border-b border-border py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <ShoppingBasket aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <span className="text-base font-semibold tracking-tight sm:text-lg">Compra Simples</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {busy ? (
            <span role="status" className="text-xs font-medium text-muted-foreground">Salvando alterações…</span>
          ) : list && localReady && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1.5 text-xs font-medium text-accent-foreground">
              <WifiOff aria-hidden="true" className="size-3.5" />
              Pronto offline
            </span>
          )}
          {list && (
            <Button
              variant="outline"
              disabled={!!pending.history || !!pending.flow || !!pending.add}
              aria-label={showHistory && !viewedReceipt ? "Voltar à lista atual" : undefined}
              onClick={toggleHistory}
            >
              {showHistory ? <ArrowLeft aria-hidden="true" /> : <FolderOpen aria-hidden="true" />}
              {showHistory && !viewedReceipt ? "Voltar" : "Minhas listas"}
            </Button>
          )}
        </div>
      </header>

      <main aria-busy={busy} className="pt-6 sm:pt-9">
        {needRefresh && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
            <p className="text-sm">Uma nova versão está disponível.</p>
            <Button variant="outline" disabled={busy} onClick={() => void applyUpdate()}>Atualizar</Button>
          </div>
        )}
        {receipt ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">
                {viewedReceipt ? "Cupom da compra" : "Compra concluída"}
              </h1>
              {!viewedReceipt && (
                <Button variant="outline" disabled={!!pending.history} onClick={() => switchList(actions.newList)}>
                  <Plus aria-hidden="true" />
                  Nova lista
                </Button>
              )}
            </div>
            {!viewedReceipt && <InlineError message={errors.history} />}
            <PurchaseReceipt list={receipt} date={receipt.completedAt ?? viewedReceipt?.createdAt} />
          </>
        ) : list && showHistory ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">Minhas listas</h1>
              <Button disabled={!!pending.history} onClick={() => switchList(actions.newList)}>
                <Plus aria-hidden="true" />
                Nova lista
              </Button>
            </div>
            <InlineError message={errors.history} />
            {savedLists ? (
              <SavedLists
                entries={savedLists}
                currentId={list.id}
                busy={!!pending.history}
                onOpen={id => switchList(() => actions.openSaved(id))}
                onArchive={archiveList}
                onViewReceipt={setViewedReceipt}
                onBuyAgain={source => switchList(() => actions.buyAgain(source))}
              />
            ) : historyLoadError ? (
              <>
                <InlineError message="Não foi possível abrir suas listas." />
                <Button variant="outline" className="mt-3" onClick={loadHistory}>Tentar novamente</Button>
              </>
            ) : (
              <p role="status" className="text-muted-foreground">Abrindo suas listas…</p>
            )}
          </>
        ) : list?.archived ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">Lista arquivada</h1>
              <Button disabled={!!pending.history} onClick={() => switchList(() => actions.restore(list.id))}>
                <ArchiveRestore aria-hidden="true" />
                Restaurar rascunho
              </Button>
            </div>
            <InlineError message={errors.history} />
            <ArchivedList list={list} />
          </>
        ) : flowProps && stage ? (
          <>
            <ol aria-label="Etapas da compra" className="flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
              {steps.map((step, index) => {
                const active = stage.step === index
                const canSwitch = (list?.status === "shopping" || list?.status === "review") && !active && index < 2
                return (
                  <li key={step} className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
                    {index > 0 && <ArrowRight aria-hidden="true" className="size-3.5 opacity-65" />}
                    {canSwitch ? (
                      <button
                        type="button"
                        disabled={!!pending.add || !!pending.flow}
                        onClick={() => openShoppingStep(index === 0)}
                        className="min-h-11 rounded-full px-2.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                      >
                        {step}
                      </button>
                    ) : (
                      <span className={cn("rounded-full px-2.5 py-1", active && "bg-accent text-accent-foreground")}>
                        {step}
                      </span>
                    )}
                  </li>
                )
              })}
            </ol>
            <h1 ref={heading} tabIndex={-1} className="mt-3.5 mb-6 text-3xl font-semibold tracking-tight outline-none sm:mb-7 sm:text-4xl">{stage.title}</h1>
            {list?.status === "review" ? (
              <Review key={flowProps.list.id} {...flowProps} />
            ) : (
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.38fr)] lg:gap-6">
                <div>
                  {viewingList && <ListEditor key={flowProps.list.id} {...flowProps} />}
                  {list?.status === "shopping" && !editingShoppingList && <Shopping {...flowProps} />}
                </div>
                <PurchaseSummary
                  {...flowProps}
                  onResumeShopping={editingShoppingList ? () => setShowList(false) : undefined}
                />
              </div>
            )}
          </>
        ) : loadError ? (
          <div className="rounded-xl border border-border bg-card p-5">
            <InlineError message="Não foi possível abrir a lista salva neste aparelho." />
            <Button variant="outline" className="mt-3" onClick={loadList}>Tentar novamente</Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">Abrindo sua lista…</p>
        )}
      </main>
    </div>
  )
}
