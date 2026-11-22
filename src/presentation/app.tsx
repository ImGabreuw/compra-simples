import {
  Archive, ArchiveRestore, ChevronRight, ClipboardList, DatabaseBackup, FolderOpen, Plus,
  ReceiptText, RefreshCw, Settings, ShoppingBasket, ShoppingCart, Upload,
} from "lucide-react"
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
import { PageHeading, WorkspaceNavigation, type PurchaseStep } from "./components/workspace.tsx"

const screen = {
  planning: { title: "Lista de compras", description: "Adicione seus produtos e estime o gasto.", analyticsScreen: "list" },
  shopping: { title: "No supermercado", description: "Toque nos produtos que colocou no carrinho.", analyticsScreen: "shopping" },
  review: { title: "Revise a compra", description: "Confira os preços e as quantidades antes de concluir.", analyticsScreen: "review" },
} as const

type AppProps = {
  actions: ShoppingListActions
  analytics: Analytics
  transfer: DataTransferActions
  datasetRevision: number
  startInHistory: boolean
  onDatasetChanged: (version: DatasetVersion) => void
}

type Panel = "settings" | "backup" | "list"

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
  const [panel, setPanel] = useState<Panel | null>(null)
  const [transferPending, setTransferPending] = useState(false)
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

  const busy = transferPending || Object.values(pending).some(Boolean)
  const flowProps = list ? { list, actions, analytics, run, pending, errors } : null
  const editingShoppingList = list?.status === "shopping" && showList
  const viewingList = list?.status === "planning" || editingShoppingList
  const stage = list && !list.archived && list.status !== "completed" ? screen[viewingList ? "planning" : list.status] : null
  const readOnlyList = viewedList?.list ?? (!showHistory && list && (list.archived || list.status === "completed") ? list : null)
  const visibleScreen = panel ? undefined : readOnlyList ? "receipt" : showHistory ? "history" : stage?.analyticsScreen
  const showHistoryButton = visibleScreen !== "history"
  const visibleListId = visibleScreen === "history" ? undefined : readOnlyList?.id ?? list?.id

  useEffect(() => {
    if (!visibleScreen) return
    const previous = lastEntry.current
    if (previous?.screen === visibleScreen && previous.listId === visibleListId) return
    lastEntry.current = { screen: visibleScreen, listId: visibleListId }
    analytics.track({ name: "shopping_stage_viewed", screen: visibleScreen, previousScreen: previous?.screen })
  }, [analytics, visibleScreen, visibleListId])

  useEffect(() => { heading.current?.focus() }, [panel, visibleListId, visibleScreen])

  const loadHistory = useCallback(() => {
    setSavedLists(null)
    setHistoryLoadError(false)
    setErrors(current => ({ ...current, history: "" }))
    void queue.current.then(actions.listSaved).then(setSavedLists, () => setHistoryLoadError(true))
  }, [actions])

  useEffect(() => {
    if (showHistory && !viewedList && !panel) loadHistory()
  }, [datasetRevision, loadHistory, panel, showHistory, viewedList])

  function openHistory() {
    setViewedList(null)
    setShowHistory(true)
    setPanel(null)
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

  function openPanel(next: Panel) {
    setTransferNotice("")
    setTransferError("")
    setPanel(next)
  }

  function importList(imported: ShoppingList) {
    setList(imported)
    setViewedList(null)
    setShowList(false)
    setShowHistory(false)
    setPanel(null)
    setErrors({})
    setTransferNotice("Lista importada.")
  }

  function importBackup(version: DatasetVersion, mode: BackupMode) {
    setPanel(null)
    setViewedList(null)
    setShowHistory(true)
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

  const activeStep = visibleScreen === "list" || visibleScreen === "shopping" || visibleScreen === "review"
    ? visibleScreen
    : undefined

  function canOpenStep(step: PurchaseStep) {
    if (!activeStep || !list || busy) return false
    if (step === "list") return true
    if (step === "shopping") return list.items.length > 0
    return list.status === "shopping" || list.status === "review"
  }

  function openStep(step: PurchaseStep) {
    if (!list || !canOpenStep(step)) return
    setTransferError("")
    setTransferNotice("")
    setShowList(step === "list" && list.status !== "planning")
    if (list.status === "review" && step !== "review") {
      void run("flow", () => actions.resumeShopping(list.id))
    } else if (step === "shopping" && list.status === "planning") {
      void run("flow", () => actions.startShopping(list.id))
    } else if (step === "review" && list.status === "shopping") {
      void run("flow", () => actions.startReview(list.id))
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
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="workspace-width flex min-h-16 items-center justify-between gap-2.5 px-4 sm:px-7 lg:px-5">
          <button
            type="button"
            className="-ml-1 flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl px-1 pr-2 text-left transition-colors enabled:hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70"
            aria-label="Compra Simples, abrir Minhas listas"
            aria-current={visibleScreen === "history" ? "page" : undefined}
            title="Minhas listas"
            disabled={busy}
            onClick={openHistory}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[0.65rem] bg-primary text-primary-foreground shadow-sm">
              <ShoppingBasket aria-hidden="true" className="size-[19px]" strokeWidth={1.85} />
            </span>
            <span className={`text-[0.9375rem] leading-tight font-bold tracking-[-0.035em] sm:text-base ${showHistoryButton ? "hidden min-[360px]:inline" : ""}`}>
              Compra Simples
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            {busy && (
              <span role="status" className="hidden text-xs font-medium text-muted-foreground sm:inline">
                {transferPending ? "Processando…" : "Salvando…"}
              </span>
            )}
            {showHistoryButton && (
              <Button variant="outline" className="has-[>svg]:px-2.5 sm:has-[>svg]:px-3" disabled={busy} onClick={openHistory}>
                <FolderOpen aria-hidden="true" />
                Minhas listas
              </Button>
            )}
            <Button
              size="icon" variant={panel === "settings" ? "secondary" : "ghost"}
              aria-label="Configurações" title="Configurações"
              aria-current={panel === "settings" ? "page" : undefined}
              disabled={busy} onClick={() => openPanel("settings")}
            >
              <Settings aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </div>
      </header>

      <div className={activeStep
        ? "workspace-width lg:grid lg:min-h-[calc(100dvh-65px)] lg:grid-cols-[12.75rem_minmax(0,1fr)]"
        : "workspace-width"}>
        {activeStep && <WorkspaceNavigation active={activeStep} canOpen={canOpenStep} openStep={openStep} />}
        <main aria-busy={busy} className="workspace-content">
          {needRefresh && (
            <div className="surface mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="flex items-center gap-2 text-sm"><RefreshCw aria-hidden="true" className="size-4 text-primary" /> Uma nova versão está disponível.</p>
              <Button variant="outline" disabled={busy} onClick={() => void applyUpdate()}>Atualizar</Button>
            </div>
          )}
          {transferNotice && <p role="status" className="mb-4 rounded-lg bg-accent px-3.5 py-2.5 text-sm font-medium text-accent-foreground">{transferNotice}</p>}
          <InlineError message={transferError} />
          {panel === "settings" ? (
            <>
              <PageHeading title="Configurações" headingRef={heading} icon={Settings} />
              <section className="surface" aria-labelledby="settings-data">
                <h2 id="settings-data" className="border-b border-border px-4 py-3.5 font-semibold tracking-tight sm:px-5">Dados</h2>
                <Button
                  variant="ghost" disabled={busy} onClick={() => openPanel("backup")}
                  aria-label="Backup dos dados" aria-describedby="settings-backup-description"
                  className="h-auto min-h-18 w-full justify-start gap-3 rounded-t-none rounded-b-[1rem] px-4 py-3 text-left whitespace-normal sm:px-5"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                    <DatabaseBackup aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">Backup dos dados</span>
                    <span id="settings-backup-description" className="mt-0.5 block text-xs text-muted-foreground">
                      Exportar ou importar listas e histórico
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </Button>
              </section>
            </>
          ) : panel ? (
            <DataTransfer
              key={panel} mode={panel} actions={transfer}
              pending={transferPending} onPendingChange={setTransferPending}
              onListImported={importList} onBackupImported={importBackup}
            />
          ) : readOnlyList ? (
            <>
              <PageHeading
                title={readOnlyList.archived ? "Lista arquivada" : "Compra concluída"}
                icon={readOnlyList.archived ? Archive : ReceiptText}
                headingRef={heading}
              >
                {readOnlyList.archived && (
                  <Button disabled={!!pending.history} onClick={() => switchList(() => actions.restore(readOnlyList.id))}>
                    <ArchiveRestore aria-hidden="true" />
                    Restaurar
                  </Button>
                )}
              </PageHeading>
              <InlineError message={errors.history} />
              <ReadOnlyReview list={readOnlyList} date={readOnlyList.completedAt ?? viewedList?.createdAt} />
              {!readOnlyList.archived && (
                <div className="mt-5 flex justify-center">
                  <Button className="min-h-12" disabled={!!pending.history} onClick={() => switchList(() => actions.buyAgain(readOnlyList))}>
                    <ShoppingCart aria-hidden="true" />
                    Comprar novamente
                  </Button>
                </div>
              )}
            </>
          ) : showHistory ? (
            <>
              <PageHeading title="Minhas listas" headingRef={heading} icon={FolderOpen}>
                <Button disabled={!!pending.history} onClick={() => switchList(actions.newList)}>
                  <Plus aria-hidden="true" />
                  Nova lista
                </Button>
              </PageHeading>
              <Button variant="outline" className="mb-5 min-h-12 w-full" disabled={busy} onClick={() => openPanel("list")}>
                <Upload aria-hidden="true" />
                Importar lista
              </Button>
              <InlineError message={errors.history} />
              {savedLists ? (
                <SavedLists
                  entries={savedLists}
                  busy={!!pending.history}
                  onOpen={openSavedList}
                  onArchive={archiveList}
                  onDownload={exportList}
                  onView={viewSavedList}
                />
              ) : historyLoadError ? (
                <div className="surface p-5">
                  <InlineError message="Não foi possível abrir suas listas." />
                  <Button variant="outline" className="mt-3" onClick={loadHistory}>Tentar novamente</Button>
                </div>
              ) : (
                <p role="status" className="surface px-5 py-7 text-sm text-muted-foreground">Abrindo suas listas…</p>
              )}
            </>
          ) : flowProps && stage ? (
            <>
              <PageHeading title={stage.title} description={stage.description} headingRef={heading}
                icon={stage.analyticsScreen === "shopping" ? ShoppingCart : stage.analyticsScreen === "review" ? ReceiptText : ClipboardList} />
              {list?.status === "review" ? (
                <Review key={flowProps.list.id} {...flowProps} />
              ) : (
                <div className="flow-grid">
                  {viewingList
                    ? <ListEditor key={flowProps.list.id} {...flowProps} />
                    : <Shopping {...flowProps} />}
                  <PurchaseSummary
                    {...flowProps}
                    onResumeShopping={editingShoppingList ? () => setShowList(false) : undefined}
                  />
                </div>
              )}
            </>
          ) : loadError ? (
            <div className="surface p-5">
              <InlineError message="Não foi possível abrir a lista salva neste aparelho." />
              <Button variant="outline" className="mt-3" onClick={loadList}>Tentar novamente</Button>
            </div>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">Abrindo sua lista…</p>
          )}
        </main>
      </div>
    </div>
  )
}
