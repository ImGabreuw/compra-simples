import { ArchiveRestore, ArrowRight, Download, Plus, ShoppingBasket, ShoppingCart } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useRegisterSW } from "virtual:pwa-register/react"
import type { Analytics, AnalyticsScreen } from "../application/analytics.ts"
import type { BackupMode, DatasetVersion } from "../application/data-backup.ts"
import type { DataTransferActions } from "../application/data-transfer-actions.ts"
import type { ShoppingListActions } from "../application/shopping-list-actions.ts"
import type { SavedShoppingList } from "../application/shopping-list-repository.ts"
import { ShoppingListError, type ShoppingList } from "../domain/shopping-list.ts"
import { InlineError, ListEditor, PurchaseSummary, ReadOnlyReview, Review, Shopping } from "./components/shopping-flow.tsx"
import { SavedLists } from "./components/saved-lists.tsx"
import { DataTransfer, downloadData, transferErrorMessage } from "./components/data-transfer.tsx"
import { Button } from "./components/ui/button.tsx"
import { cn } from "./lib/utils.ts"

const screen = {
  planning: { title: "Sua lista de compras", step: 0, analyticsScreen: "list" },
  shopping: { title: "No supermercado", step: 1, analyticsScreen: "shopping" },
  review: { title: "Revise a compra", step: 2, analyticsScreen: "review" },
} as const

const steps = ["Lista", "Comprar", "Revisar"]

type AppProps = {
  actions: ShoppingListActions
  analytics: Analytics
  transfer: DataTransferActions
  datasetRevision: number
  startInHistory: boolean
  onDatasetChanged: (version: DatasetVersion) => void
}

export function App({ actions, analytics, transfer, datasetRevision, startInHistory, onDatasetChanged }: AppProps) {
  const [list, setList] = useState<ShoppingList | null>(null)
  const [showList, setShowList] = useState(false)
  const [showHistory, setShowHistory] = useState(startInHistory)
  const [viewedList, setViewedList] = useState<SavedShoppingList | null>(null)
  const [savedLists, setSavedLists] = useState<SavedShoppingList[] | null>(null)
  const [historyLoadError, setHistoryLoadError] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [pending, setPending] = useState<Record<string, number>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [transferPanel, setTransferPanel] = useState<"backup" | "list" | null>(null)
  const [transferNotice, setTransferNotice] = useState(startInHistory ? "Dados restaurados." : "")
  const [transferError, setTransferError] = useState("")
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const heading = useRef<HTMLHeadingElement>(null)
  const lastEntry = useRef<{ screen: AnalyticsScreen; listId?: string } | null>(null)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  const loadList = useCallback(() => {
    setLoadError(false)
    void actions.open().then(setList, () => setLoadError(true))
  }, [actions])

  useEffect(() => { if (!startInHistory) loadList() }, [loadList, startInHistory])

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
        analytics.track({
          name: "shopping_action_failed",
          screen: visibleScreen,
          reason: error instanceof ShoppingListError ? "validation" : "storage",
        })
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
  const flowProps = list ? { list, actions, analytics, run, pending, errors } : null
  const editingShoppingList = list?.status === "shopping" && showList
  const viewingList = list?.status === "planning" || editingShoppingList
  const stage = list && !list.archived && list.status !== "completed" ? screen[viewingList ? "planning" : list.status] : null
  const readOnlyList = viewedList?.list ?? (!showHistory && list && (list.archived || list.status === "completed") ? list : null)
  const exportTarget = !transferPanel && (readOnlyList ?? (!showHistory ? list : null))
  const fullWidth = showHistory || readOnlyList !== null || list?.status === "review"
  const visibleScreen = transferPanel ? undefined : readOnlyList ? "receipt" : showHistory ? "history" : stage?.analyticsScreen
  const visibleListId = visibleScreen === "history" ? undefined : readOnlyList?.id ?? list?.id

  useEffect(() => {
    if (!visibleScreen) return
    const previous = lastEntry.current
    if (previous?.screen === visibleScreen && previous.listId === visibleListId) return
    lastEntry.current = { screen: visibleScreen, listId: visibleListId }
    analytics.track({ name: "shopping_stage_viewed", screen: visibleScreen, previousScreen: previous?.screen })
  }, [analytics, visibleScreen, visibleListId])

  useEffect(() => { heading.current?.focus() }, [list?.id, list?.status, list?.archived, stage?.step, showHistory, viewedList])

  const loadHistory = useCallback(() => {
    setSavedLists(null)
    setHistoryLoadError(false)
    setErrors(current => ({ ...current, history: "" }))
    void queue.current.then(actions.listSaved).then(setSavedLists, () => setHistoryLoadError(true))
  }, [actions])

  useEffect(() => {
    if (showHistory && !viewedList && !transferPanel) loadHistory()
  }, [datasetRevision, loadHistory, showHistory, transferPanel, viewedList])

  function openHistory() {
    setViewedList(null)
    setShowHistory(true)
    setTransferPanel(null)
    setTransferError("")
    setTransferNotice("")
  }

  function switchList(action: () => Promise<ShoppingList>) {
    void run("history", action, selected => {
      setList(selected)
      setShowList(false)
      setShowHistory(false)
      setViewedList(null)
      setErrors({})
    })
  }

  function openTransfer(panel: "backup" | "list") {
    setTransferNotice("")
    setTransferError("")
    setTransferPanel(panel)
  }

  function importList(imported: ShoppingList) {
    setList(imported)
    setViewedList(null)
    setShowList(false)
    setShowHistory(false)
    setTransferPanel(null)
    setErrors({})
    setTransferNotice("Lista importada.")
  }

  function importBackup(version: DatasetVersion, mode: BackupMode) {
    setTransferPanel(null)
    if (mode === "add") setTransferNotice("Backup importado.")
    onDatasetChanged(version)
  }

  function exportList(target: ShoppingList) {
    setTransferError("")
    setTransferNotice("")
    try {
      downloadData("lista", transfer.exportShoppingList(target))
    } catch (error) {
      setTransferError(transferErrorMessage(error))
    }
  }

  function openSavedList(listId: string) {
    switchList(async () => {
      const selected = await actions.openSaved(listId)
      const kind = selected.archived ? "archived" : selected.status === "completed" ? "completed" : "draft"
      analytics.track({ name: "saved_list_opened", kind })
      return selected
    })
  }

  function viewSavedList(entry: SavedShoppingList) {
    setViewedList(entry)
    analytics.track({ name: "saved_list_opened", kind: entry.list.archived ? "archived" : "completed" })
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
          {busy && (
            <span role="status" className="text-xs font-medium text-muted-foreground">Salvando alterações…</span>
          )}
          {exportTarget && exportTarget.items.length > 0 && (
            <Button size="icon" variant="outline" aria-label="Exportar lista" title="Exportar lista"
              disabled={busy} onClick={() => exportList(exportTarget)}>
              <Download aria-hidden="true" />
            </Button>
          )}
          {list && !transferPanel && (!showHistory || viewedList) && (
            <Button
              variant="outline"
              disabled={!!pending.history || !!pending.flow || !!pending.add}
              onClick={openHistory}
            >
              Minhas listas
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
        {transferNotice && <p role="status" className="mb-3 text-sm">{transferNotice}</p>}
        <InlineError message={transferError} />
        {transferPanel ? (
          <DataTransfer
            key={transferPanel} mode={transferPanel} actions={transfer} close={() => setTransferPanel(null)}
            onListImported={importList} onBackupImported={importBackup}
          />
        ) : readOnlyList ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">
                {viewedList || readOnlyList.archived ? "Revisar" : "Compra concluída"}
              </h1>
              {readOnlyList.archived ? (
                <Button disabled={!!pending.history} onClick={() => switchList(() => actions.restore(readOnlyList.id))}>
                  <ArchiveRestore aria-hidden="true" />
                  Restaurar
                </Button>
              ) : (
                <Button disabled={!!pending.history} onClick={() => switchList(() => actions.buyAgain(readOnlyList))}>
                  <ShoppingCart aria-hidden="true" />
                  Comprar novamente
                </Button>
              )}
            </div>
            <InlineError message={errors.history} />
            <ReadOnlyReview list={readOnlyList} date={readOnlyList.completedAt ?? viewedList?.createdAt} />
          </>
        ) : showHistory ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">Minhas listas</h1>
              <Button disabled={!!pending.history} onClick={() => switchList(actions.newList)}>
                <Plus aria-hidden="true" />
                Nova lista
              </Button>
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => openTransfer("backup")}>Backup dos dados</Button>
              <Button variant="outline" disabled={busy} onClick={() => openTransfer("list")}>Importar lista</Button>
            </div>
            <InlineError message={errors.history} />
            {savedLists ? (
              <SavedLists
                entries={savedLists}
                busy={!!pending.history}
                onOpen={openSavedList}
                onArchive={archiveList}
                onView={viewSavedList}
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
