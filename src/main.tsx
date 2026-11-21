import { createRoot } from "react-dom/client"
import { disabledAnalytics } from "./application/analytics.ts"
import type { DatasetVersion } from "./application/data-backup.ts"
import { createDataTransferActions } from "./application/data-transfer-actions.ts"
import { createShoppingListActions } from "./application/shopping-list-actions.ts"
import { locateCheckedItem } from "./infrastructure/analytics/check-location.ts"
import { createGoogleAnalytics } from "./infrastructure/analytics/google-analytics.ts"
import { createIndexedDbShoppingListRepository } from "./infrastructure/indexeddb/shopping-list-repository.ts"
import { createIndexedDbBackupRepository } from "./infrastructure/indexeddb/backup-repository.ts"
import { App } from "./presentation/app.tsx"
import "./presentation/styles/globals.css"

const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim()
const googleAnalytics = /^G-[A-Z0-9]+$/.test(measurementId ?? "") && measurementId
  ? createGoogleAnalytics(measurementId, import.meta.env.BASE_URL, import.meta.env.VITE_GA_DEBUG === "true")
  : undefined
const analytics = googleAnalytics?.analytics ?? disabledAnalytics
const container = document.getElementById("root")
if (!container) throw new Error("Application root not found")

const root = createRoot(container)
const backup = createIndexedDbBackupRepository()
function openDatasetChannel() {
  try {
    return typeof BroadcastChannel === "function" ? new BroadcastChannel("compra-simples-dataset") : null
  } catch {
    return null
  }
}

const channel = openDatasetChannel()
const newId = () => crypto.randomUUID()
let version: DatasetVersion | undefined
let appKey = 0

function createActions(generation?: number) {
  const repository = createIndexedDbShoppingListRepository(googleAnalytics?.flush, generation)
  const shopping = createShoppingListActions(repository, newId, locateCheckedItem)
  return { shopping, transfer: createDataTransferActions(backup, shopping, newId) }
}

let actions = createActions()

function render() {
  root.render(
    <App
      key={appKey}
      actions={actions.shopping}
      analytics={analytics}
      transfer={actions.transfer}
      datasetRevision={version?.revision ?? 0}
      startInHistory={appKey > 0}
      onDatasetChanged={changed}
    />,
  )
}

function refresh(next: DatasetVersion, local = false) {
  if (version && next.revision <= version.revision) return
  if ((version && next.generation !== version.generation) || (!version && local && next.generation > 0)) {
    actions = createActions(next.generation)
    appKey++
  }
  version = next
  render()
}

function changed(next: DatasetVersion) {
  refresh(next, true)
  channel?.postMessage("changed")
}

function readVersion() {
  void backup.version().then(refresh).catch(() => undefined)
}

channel?.addEventListener("message", readVersion)
window.addEventListener("focus", readVersion)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") readVersion()
})

render()
readVersion()
