import { addPlannedItem, createShoppingList, getEstimatedTotals, type ShoppingList } from "../domain/shopping-list.ts"
import { mergeBackup, type BackupMode, type BackupRepository, type ImportSummary } from "./data-backup.ts"
import { portableListMaxItems, readBackup, readPortableList, type DataBackup, type PortableList } from "./data-transfer-schema.ts"
import { encodeTransfer } from "./transfer-json.ts"
import type { ShoppingListActions } from "./shopping-list-actions.ts"

export type BackupPreview = { data: DataBackup; summary: ImportSummary; revision: number; currentCount: number }
export type ShoppingListPreview = { list: ShoppingList; defaults: number; totals: ReturnType<typeof getEstimatedTotals> }

export const listTransferExample: PortableList = {
  format: "compra-simples-list",
  version: 1,
  items: [
    { name: "Ovos", quantity: 12 },
    { name: "Arroz", quantity: 1, desiredUnitPriceCents: 2590 },
    { name: "Tomate" },
  ],
}

const listTransferSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  required: ["format", "version", "items"],
  additionalProperties: false,
  properties: {
    format: { const: "compra-simples-list" },
    version: { type: "integer", const: 1 },
    items: {
      type: "array",
      minItems: 1,
      maxItems: portableListMaxItems,
      items: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          name: { type: "string", pattern: "\\S" },
          quantity: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
          desiredUnitPriceCents: { type: ["integer", "null"], minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        },
      },
    },
  },
}

export const listTransferPrompt = [
  'Transcreva a lista da foto na mesma ordem. Responda apenas com JSON válido, sem cercas de código, seguindo o JSON Schema abaixo. Use name para o produto. Inclua quantity somente para um número inteiro de unidades claramente escrito. Preserve medidas no nome, como "Arroz 5 kg". Inclua desiredUnitPriceCents apenas para um preço por unidade claramente indicado. R$ 25,90 vira 2590. Omita quantidades e preços incertos. Se o nome estiver ilegível, peça confirmação antes de gerar o JSON.',
  `Exemplo de saída\n${JSON.stringify(listTransferExample, null, 2)}`,
  `JSON Schema\n${JSON.stringify(listTransferSchema, null, 2)}`,
].join("\n\n")

export function createDataTransferActions(repository: BackupRepository, shopping: ShoppingListActions, newId: () => string) {
  return {
    version: () => repository.version(),
    async exportBackup() {
      const { data } = await repository.read()
      const envelope: DataBackup = {
        format: "compra-simples-backup", version: 1, exportedAt: new Date().toISOString(), ...data,
      }
      return encodeTransfer("backup", envelope)
    },
    async previewBackupImport(source: string): Promise<BackupPreview> {
      const data = readBackup(source)
      const current = await repository.read()
      const { summary } = mergeBackup(current.data, data)
      return { data, summary, revision: current.version.revision, currentCount: current.data.shoppingLists.length }
    },
    importBackup(preview: BackupPreview, mode: BackupMode) {
      return repository.restore(preview.data, mode, preview.revision)
    },
    exportShoppingList(list: ShoppingList) {
      const portable: PortableList = {
        format: "compra-simples-list",
        version: 1,
        items: list.items.map(item => ({
          name: item.name,
          ...(item.plannedQuantity !== null && item.plannedQuantitySource !== "default" && { quantity: item.plannedQuantity }),
          ...(item.desiredUnitPriceCents != null && { desiredUnitPriceCents: item.desiredUnitPriceCents }),
        })),
      }
      const encoded = encodeTransfer("list", portable)
      readPortableList(encoded)
      return encoded
    },
    previewShoppingListImport(source: string): ShoppingListPreview {
      const portable = readPortableList(source)
      const draft = createShoppingList(newId())
      const items = portable.items.map(item => addPlannedItem(
        draft, newId(), item.name, item.quantity, item.desiredUnitPriceCents ?? null,
      ).items[0])
      const list = { ...draft, items }
      const totals = getEstimatedTotals(list)
      return { list, defaults: portable.items.filter(item => item.quantity === undefined).length, totals }
    },
    importShoppingList(preview: ShoppingListPreview) {
      return shopping.importDraft(preview.list)
    },
  }
}

export type DataTransferActions = ReturnType<typeof createDataTransferActions>
