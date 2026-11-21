import { createRoot } from "react-dom/client"
import { disabledAnalytics } from "./application/analytics.ts"
import { createShoppingListActions } from "./application/shopping-list-actions.ts"
import { locateCheckedItem } from "./infrastructure/analytics/check-location.ts"
import { createGoogleAnalytics } from "./infrastructure/analytics/google-analytics.ts"
import { createIndexedDbShoppingListRepository } from "./infrastructure/indexeddb/shopping-list-repository.ts"
import { App } from "./presentation/app.tsx"
import "./presentation/styles/globals.css"

const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim()
const googleAnalytics = /^G-[A-Z0-9]+$/.test(measurementId ?? "") && measurementId
  ? createGoogleAnalytics(measurementId, import.meta.env.BASE_URL, import.meta.env.VITE_GA_DEBUG === "true")
  : undefined
const repository = createIndexedDbShoppingListRepository(googleAnalytics?.flush)
const actions = createShoppingListActions(repository, () => crypto.randomUUID(), locateCheckedItem)
const analytics = googleAnalytics?.analytics ?? disabledAnalytics
const root = document.getElementById("root")
if (!root) throw new Error("Application root not found")

createRoot(root).render(<App actions={actions} analytics={analytics} />)
