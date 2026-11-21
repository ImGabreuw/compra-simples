import { Copy } from "lucide-react"
import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { StaleBackupPreview, type BackupMode, type DatasetVersion } from "../../application/data-backup.ts"
import {
  listTransferPrompt, type BackupPreview, type DataTransferActions, type ShoppingListPreview,
} from "../../application/data-transfer-actions.ts"
import { checkTransferSize, TransferError } from "../../application/transfer-json.ts"
import type { ShoppingList } from "../../domain/shopping-list.ts"
import { formatCurrency } from "../lib/amount.ts"
import { Button } from "./ui/button.tsx"
import { Input } from "./ui/input.tsx"
import { Label } from "./ui/label.tsx"

type Props = {
  mode: "backup" | "list"
  actions: DataTransferActions
  close: () => void
  onListImported: (list: ShoppingList) => void
  onBackupImported: (version: DatasetVersion, mode: BackupMode) => void
}

export function downloadData(kind: "backup" | "lista", content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `compra-simples-${kind}-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

export function transferErrorMessage(error: unknown) {
  if (error instanceof TransferError) return error.message
  if (error instanceof DOMException && error.name === "QuotaExceededError") return "Espaço insuficiente para importar os dados."
  return "Não foi possível acessar os dados. Tente novamente."
}

export function DataTransfer({ mode, actions, close, onListImported, onBackupImported }: Props) {
  const [pasted, setPasted] = useState("")
  const [backup, setBackup] = useState<BackupPreview | null>(null)
  const [draft, setDraft] = useState<ShoppingListPreview | null>(null)
  const [source, setSource] = useState("")
  const [pending, setPending] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [copyStatus, setCopyStatus] = useState("")
  const inFlight = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const promptField = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { heading.current?.focus() }, [])

  async function run(operation: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setError("")
    setMessage("")
    setPending(true)
    try {
      await operation()
    } catch (failure) {
      setError(transferErrorMessage(failure))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  function resetPreview() {
    setBackup(null)
    setDraft(null)
    setConfirmReplace(false)
  }

  async function preview(text: string) {
    if (mode === "backup") {
      setBackup(await actions.previewBackupImport(text))
      setSource(text)
    } else {
      setDraft(actions.previewShoppingListImport(text))
    }
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    resetPreview()
    setPasted("")
    void run(async () => {
      checkTransferSize(mode, file.size)
      let text: string
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
      } catch {
        throw new TransferError("Selecione um arquivo JSON em UTF-8.")
      }
      await preview(text)
    })
  }

  function restore(how: BackupMode) {
    if (!backup) return
    void run(async () => {
      const selected = backup
      try {
        const version = await actions.importBackup(selected, how)
        onBackupImported(version, how)
      } catch (failure) {
        if (!(failure instanceof StaleBackupPreview)) throw failure
        setConfirmReplace(false)
        setBackup(await actions.previewBackupImport(source))
        throw failure
      }
    })
  }

  function exportBackup() {
    void run(async () => {
      downloadData("backup", await actions.exportBackup())
      setMessage("Backup gerado.")
    })
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(listTransferPrompt)
      setCopyStatus("Prompt copiado.")
    } catch {
      promptField.current?.focus()
      promptField.current?.select()
      setCopyStatus("Texto selecionado. Use a opção Copiar do seu aparelho.")
    }
  }

  const entries = backup?.data.shoppingLists ?? []
  const archived = entries.filter(({ list }) => list.archived).length
  const completed = entries.filter(({ list }) => list.status === "completed").length
  const drafts = entries.length - completed - archived

  return (
    <section aria-labelledby="transfer-heading" aria-busy={pending} className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} id="transfer-heading" className="text-3xl font-semibold tracking-tight">
          {mode === "backup" ? "Backup dos dados" : "Importar lista"}
        </h1>
        <Button variant="outline" disabled={pending} onClick={close}>Minhas listas</Button>
      </div>

      {mode === "backup" && (
        <div className="grid justify-items-start gap-2 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Quem tiver o arquivo pode ler os dados, inclusive locais de compra.</p>
          <Button disabled={pending} onClick={exportBackup}>Exportar dados</Button>
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4">
        <Label htmlFor="transfer-file">{mode === "backup" ? "Importar dados" : "Arquivo JSON"}</Label>
        <Input id="transfer-file" type="file" accept=".json,application/json" disabled={pending} onChange={selectFile} />
        {mode === "list" && (
          <>
            <Label htmlFor="transfer-text">Colar JSON</Label>
            <textarea
              id="transfer-text" value={pasted} disabled={pending}
              className="min-h-28 rounded-md border border-input bg-background p-2 font-mono text-sm"
              onChange={event => { setPasted(event.currentTarget.value); resetPreview(); setError("") }}
            />
            <div><Button disabled={pending || !pasted.trim()} onClick={() => void run(() => preview(pasted))}>Conferir JSON</Button></div>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Converter uma foto com IA</summary>
              <div className="mt-2 grid gap-2">
                <p>Anexe a foto à ferramenta de IA e cole o prompt. Depois cole o JSON gerado aqui.</p>
                <Label htmlFor="transfer-prompt">Prompt completo</Label>
                <textarea
                  ref={promptField} id="transfer-prompt" readOnly value={listTransferPrompt}
                  className="min-h-44 w-full rounded-md border border-input bg-background p-2 font-mono"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => void copyPrompt()}>
                    <Copy aria-hidden="true" />
                    Copiar prompt
                  </Button>
                  <span role="status">{copyStatus}</span>
                </div>
              </div>
            </details>
          </>
        )}
      </div>

      {backup && (
        <div className="grid gap-3 rounded-xl border border-border bg-card p-4">
          <p className="font-medium">Backup de {new Date(backup.data.exportedAt).toLocaleString("pt-BR")}</p>
          <p className="text-sm">{drafts} rascunhos · {completed} concluídas · {archived} arquivadas</p>
          <p className="text-sm">{backup.summary.newLists} novas · {backup.summary.identicalLists} já salvas · {backup.summary.newEvents} novos eventos</p>
          {backup.summary.conflicts > 0 && (
            <p role="alert" className="text-sm text-destructive">Há registros com o mesmo identificador e conteúdo diferente.</p>
          )}
          {confirmReplace ? (
            <div className="grid gap-3 border-t border-border pt-3">
              <p className="text-sm">As {backup.currentCount} listas atuais e seu histórico serão substituídos.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={pending} onClick={exportBackup}>Exportar dados atuais</Button>
                <Button variant="outline" disabled={pending} onClick={() => setConfirmReplace(false)}>Cancelar</Button>
                <Button variant="destructive" disabled={pending} onClick={() => restore("replace")}>Confirmar substituição</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button disabled={pending || backup.summary.conflicts > 0} onClick={() => restore("add")}>Adicionar dados</Button>
              <Button variant="outline" disabled={pending} onClick={() => setConfirmReplace(true)}>Substituir dados</Button>
            </div>
          )}
        </div>
      )}

      {draft && (
        <div className="grid gap-3 rounded-xl border border-border bg-card p-4">
          <p className="font-medium">Confira os produtos antes de criar a lista.</p>
          <ul aria-label="Produtos para importar" className="grid max-h-64 gap-2 overflow-auto text-sm">
            {draft.list.items.map(item => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 border-b border-border pb-1.5">
                <span className="min-w-0 break-words">{item.name}</span>
                <span>{item.plannedQuantity} un.{item.desiredUnitPriceCents != null && ` · ${formatCurrency(item.desiredUnitPriceCents)} por un.`}</span>
              </li>
            ))}
          </ul>
          {draft.defaults > 0 && <p className="text-sm">Itens sem quantidade preenchida recebem 1 un.</p>}
          {draft.totals.pendingCount < draft.list.items.length && (
            <p className="text-sm">Estimativa com os preços informados: {formatCurrency(draft.totals.totalCents)}</p>
          )}
          <div>
            <Button disabled={pending} onClick={() => void run(async () => onListImported(await actions.importShoppingList(draft)))}>
              Criar lista
            </Button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  )
}
