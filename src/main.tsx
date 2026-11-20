import { createRoot } from "react-dom/client"
import { createShoppingListActions } from "./application/shopping-list-actions.ts"
import { createIndexedDbShoppingListRepository } from "./infrastructure/indexeddb/shopping-list-repository.ts"
import { App } from "./presentation/app.tsx"
import "./presentation/styles/globals.css"

const repository = createIndexedDbShoppingListRepository()
const actions = createShoppingListActions(repository, () => crypto.randomUUID())
const root = document.getElementById("root")
if (!root) throw new Error("Application root not found")

createRoot(root).render(<App actions={actions} />)
