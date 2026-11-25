import { expect, test, type Page } from "@playwright/test"

const product = (page: Page) => page.getByRole("combobox", { name: "Produto", exact: true })
const options = (page: Page) => page.getByRole("listbox", { name: "Sugestões de produtos" }).getByRole("option")
const option = (page: Page, name: string) => options(page).and(page.getByRole("option", { name, exact: true }))
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const products = (page: Page) => page.getByRole("list", { name: "Produtos da lista" })

function completedList(id: string, names: string[], unchecked = "Pão fora do carrinho") {
  const createdAt = 1_700_000_000_000
  return {
    revision: 0,
    createdAt,
    list: {
      id,
      status: "completed",
      items: [...names, unchecked].map((name, i) => ({
        id: `${id}-item-${i}`,
        name,
        plannedQuantity: 1,
        checked: i < names.length,
        purchasedQuantity: i < names.length ? 1 : null,
        unitPriceCents: i < names.length ? 300 : null,
      })),
    },
  }
}

async function restoreHistory(page: Page, shoppingLists: ReturnType<typeof completedList>[]) {
  await button(page, "Compra Simples, abrir Minhas listas").click()
  await button(page, "Configurações").click()
  await button(page, "Backup dos dados").click()
  await page.getByLabel("Importar dados").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "compra-simples-backup",
      version: 1,
      exportedAt: "2025-01-01T00:00:00.000Z",
      shoppingLists,
      shoppingEvents: [],
    })),
  })
  await button(page, "Substituir dados").click()
  await button(page, "Confirmar substituição").click()
  await expect(page.getByRole("heading", { name: "Minhas listas" })).toBeVisible()
}

test("uses purchased names offline and keeps the rest of the form after a touch selection", async ({ page, context }) => {
  await page.goto("/")
  await product(page).pressSequentially("pao")
  await expect(options(page)).toHaveCount(0)
  await restoreHistory(page, [completedList("compra", ["Pão francês", "Pão doce"])])
  await button(page, "Nova lista").click()
  await product(page).fill("pao")
  await expect(option(page, "Pão francês")).toBeVisible()
  await expect(options(page)).toHaveCount(2)

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole("combobox", { name: "Unidade de medida" }).selectOption("kg")
  await page.getByRole("textbox", { name: "Peso", exact: true }).fill("0,15")
  await page.getByLabel("Preço (opcional)").fill("3,00")
  await product(page).fill("pao frnaces")
  await option(page, "Pão francês").tap()
  await expect(product(page)).toBeFocused()
  await expect(product(page)).toHaveValue("Pão francês")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(products(page)).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: "Peso", exact: true })).toHaveValue("0,15")
  await expect(page.getByRole("combobox", { name: "Unidade de medida" })).toHaveValue("kg")
  await expect(page.getByLabel("Preço (opcional)")).toHaveValue(/3,00/)
  await button(page, "Adicionar").tap()
  await expect(products(page).getByText("Pão francês", { exact: true })).toBeVisible()
  await expect(products(page).getByText(/20,00\/kg/)).toBeVisible()
})

test("keyboard selection is manual and an edited suggestion is saved as typed", async ({ page }) => {
  await page.goto("/")
  await restoreHistory(page, [completedList("compra", ["Arroz 1 kg", "Arroz 5 kg"])])
  await button(page, "Nova lista").click()
  const field = product(page)
  await field.fill("a")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await field.dispatchEvent("compositionstart")
  await field.pressSequentially("rr")
  await expect(option(page, "Arroz 1 kg")).toBeVisible()
  await field.press("ArrowDown")
  await expect(field).not.toHaveAttribute("aria-activedescendant", /.+/)
  await field.press("Enter")
  await expect(products(page)).toHaveCount(0)
  await field.dispatchEvent("compositionend")
  await field.fill("arr")
  await expect(option(page, "Arroz 1 kg")).toBeVisible()
  await expect(field).not.toHaveAttribute("aria-activedescendant", /.+/)
  await field.press("ArrowDown")
  await expect(option(page, "Arroz 1 kg")).toHaveAttribute("aria-selected", "true")
  await field.press("Escape")
  await expect(field).toHaveValue("arr")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await field.press("ArrowDown")
  await field.press("ArrowDown")
  await expect(option(page, "Arroz 5 kg")).toHaveAttribute("aria-selected", "true")
  await field.press("Enter")
  await expect(field).toHaveValue("Arroz 5 kg")
  await expect(products(page)).toHaveCount(0)
  await field.fill("Arroz 2 kg")
  await field.press("Enter")
  await expect(products(page).getByText("Arroz 2 kg", { exact: true })).toBeVisible()

  await field.fill("arr")
  await expect(page.getByRole("listbox")).toBeVisible()
  await field.press("Tab")
  await expect(page.getByLabel("Preço (opcional)")).toBeFocused()
  await expect(field).toHaveValue("arr")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await field.focus()
  await field.press("Enter")
  await expect(products(page).getByText("arr", { exact: true })).toBeVisible()
})

test("allows adding free text if history cannot be read", async ({ page }) => {
  await page.addInitScript(() => {
    IDBIndex.prototype.getAll = () => { throw new DOMException("History read failed", "UnknownError") }
  })
  await page.goto("/")
  const field = product(page)
  await field.pressSequentially("fei")
  await expect(options(page)).toHaveCount(0)
  await field.fill("Produto novo")
  await field.press("Enter")
  await expect(products(page).getByText("Produto novo", { exact: true })).toBeVisible()
  await expect(page.getByRole("listbox")).toHaveCount(0)
})

test("rebuilds suggestions after a backup replaces a large history in another tab", async ({ page, context }) => {
  await page.goto("/")
  const history = Array.from({ length: 200 }, (_, list) => completedList(`compra-${list}`, [
    "Banana prata",
    ...Array.from({ length: 14 }, (_, item) => `Produto ${list}-${item}`),
  ]))
  await restoreHistory(page, history)
  await button(page, "Nova lista").click()
  await product(page).fill("banana")
  await expect(option(page, "Banana prata")).toBeVisible()
  const backupTab = await context.newPage()
  await backupTab.goto("/")
  await restoreHistory(backupTab, [completedList("outra-compra", ["Banana nanica"])])
  await expect(page.getByRole("heading", { name: "Minhas listas" })).toBeVisible()
  await expect(option(page, "Banana prata")).toHaveCount(0)
  await button(page, "Nova lista").click()
  await product(page).fill("banana")
  await expect(options(page)).toHaveText(["Banana nanica"])
})
