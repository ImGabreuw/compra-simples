import { ChevronDown, Copy, DatabaseBackup, Download, ScanLine, Upload } from "lucide-react"
import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { StaleBackupPreview, type BackupMode, type DatasetVersion } from "../../application/data-backup.ts"
import {
  listTransferPrompt, type BackupPreview, type DataTransferActions, type ShoppingListPreview,
} from "../../application/data-transfer-actions.ts"
import { checkTransferSize, TransferError } from "../../application/transfer-json.ts"
import type { ShoppingList } from "../../domain/shopping-list.ts"
import { formatCurrency, formatItemQuantity, formatPricePerKilogram } from "../lib/amount.ts"
import { Button } from "./ui/button.tsx"
import { Input } from "./ui/input.tsx"
import { Label } from "./ui/label.tsx"
import { PageHeading } from "./workspace.tsx"

type Props = {
  mode: "backup" | "list"
  actions: DataTransferActions
  pending: boolean
  onPendingChange: (pending: boolean) => void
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

export function DataTransfer({ mode, actions, pending, onPendingChange, onListImported, onBackupImported }: Props) {
  const [pasted, setPasted] = useState("")
  const [backup, setBackup] = useState<BackupPreview | null>(null)
  const [draft, setDraft] = useState<ShoppingListPreview | null>(null)
  const [source, setSource] = useState("")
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
    onPendingChange(true)
    try {
      await operation()
    } catch (failure) {
      setError(transferErrorMessage(failure))
    } finally {
      inFlight.current = false
      onPendingChange(false)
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
    <section aria-label={mode === "backup" ? "Backup dos dados" : "Importar lista"} aria-busy={pending}>
      <PageHeading
        title={mode === "backup" ? "Backup dos dados" : "Importar lista"}
        icon={mode === "backup" ? DatabaseBackup : Upload}
        headingRef={heading}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.68fr)]">
        <div className="grid min-w-0 gap-4">
          <div className="surface grid gap-4 p-4 sm:p-5">
            <div className="grid gap-2">
              <Label htmlFor="transfer-file">{mode === "backup" ? "Importar dados" : "Arquivo JSON"}</Label>
              <Input
                id="transfer-file" type="file" accept=".json,application/json" disabled={pending} onChange={selectFile}
                className="h-auto bg-muted/60 py-1 file:mr-2.5 file:h-9 file:cursor-pointer file:rounded-md file:bg-card file:px-2.5 file:font-semibold"
              />
            </div>
            {mode === "list" && (
              <div className="grid gap-2 border-t border-border pt-4">
                <Label htmlFor="transfer-text">Colar JSON</Label>
                <textarea
                  id="transfer-text" value={pasted} disabled={pending}
                  className="min-h-32 w-full min-w-0 rounded-lg border border-input bg-card p-3 font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  onChange={event => { setPasted(event.currentTarget.value); resetPreview(); setError("") }}
                />
                <div><Button disabled={pending || !pasted.trim()} onClick={() => void run(() => preview(pasted))}>Conferir JSON</Button></div>
              </div>
            )}
            {error && <p role="alert" className="break-words text-sm font-medium text-destructive">{error}</p>}
            {message && <p role="status" className="text-sm font-medium text-primary">{message}</p>}
          </div>

          {backup && (
            <div className="surface grid min-w-0 gap-3 p-4 sm:p-5">
              <h2 className="font-semibold tracking-tight">Backup de {new Date(backup.data.exportedAt).toLocaleString("pt-BR")}</h2>
              <dl className="grid grid-cols-3 gap-2">
                {[
                  { label: "Rascunhos", count: drafts },
                  { label: "Concluídas", count: completed },
                  { label: "Arquivadas", count: archived },
                ].map(({ label, count }) => (
                  <div key={label} className="min-w-0 rounded-lg bg-muted px-2 py-2.5 sm:px-3">
                    <dt className="text-xs break-words text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums">{count}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm leading-6 text-muted-foreground">{backup.summary.newLists} novas · {backup.summary.identicalLists} já salvas · {backup.summary.newEvents} novos eventos</p>
              {backup.summary.conflicts > 0 && (
                <p role="alert" className="text-sm text-destructive">Há registros com o mesmo identificador e conteúdo diferente.</p>
              )}
              {confirmReplace ? (
                <div className="grid gap-3 rounded-xl border border-destructive/25 p-3.5">
                  <p className="text-sm leading-6">As {backup.currentCount} listas atuais e seu histórico serão substituídos.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" disabled={pending} onClick={exportBackup}>Exportar dados atuais</Button>
                    <Button variant="outline" disabled={pending} onClick={() => setConfirmReplace(false)}>Cancelar</Button>
                    <Button variant="destructive" disabled={pending} onClick={() => restore("replace")}>Confirmar substituição</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button disabled={pending || backup.summary.conflicts > 0} onClick={() => restore("add")}>Adicionar dados</Button>
                  <Button variant="outline" disabled={pending} onClick={() => setConfirmReplace(true)}>Substituir dados</Button>
                </div>
              )}
            </div>
          )}

          {draft && (
            <div className="surface grid gap-3 p-4 sm:p-5">
              <h2 className="font-semibold tracking-tight">Confira os produtos antes de criar a lista.</h2>
              <ul aria-label="Produtos para importar" className="max-h-64 divide-y divide-border overflow-auto rounded-lg border border-border">
                {draft.list.items.map(item => (
                  <li key={item.id} className="flex flex-wrap justify-between gap-2 px-3 py-2.5 text-sm">
                    <span className="min-w-0 font-medium break-words">{item.name}</span>
                    <span className="text-muted-foreground">
                      {formatItemQuantity(item.plannedQuantity ?? 1, item.quantityUnit ?? "un")}
                      {item.desiredUnitPriceCents != null && ` · ${item.quantityUnit === "kg"
                        ? formatPricePerKilogram(item.desiredUnitPriceCents, item.plannedQuantity)
                        : `${formatCurrency(item.desiredUnitPriceCents)} por un.`}`}
                    </span>
                  </li>
                ))}
              </ul>
              {draft.defaults > 0 && <p className="text-sm leading-5 text-muted-foreground">Itens sem quantidade preenchida recebem 1 un.</p>}
              {draft.totals.pendingCount < draft.list.items.length && (
                <p className="text-sm text-muted-foreground">Estimativa com os preços informados: <strong className="text-foreground">{formatCurrency(draft.totals.totalCents)}</strong></p>
              )}
              <div>
                <Button disabled={pending} onClick={() => void run(async () => onListImported(await actions.importShoppingList(draft)))}>
                  Criar lista
                </Button>
              </div>
            </div>
          )}
        </div>

        {mode === "backup" ? (
          <aside className="surface grid justify-items-start gap-3 p-4 sm:p-5">
            <span className="grid size-10 place-items-center rounded-lg bg-accent text-primary"><Download aria-hidden="true" className="size-5" /></span>
            <h2 className="font-semibold tracking-tight">Exportar seus dados</h2>
            <p className="text-sm leading-6 text-muted-foreground">Quem tiver o arquivo pode ler os dados, inclusive locais de compra.</p>
            <Button disabled={pending} onClick={exportBackup}>Exportar dados</Button>
          </aside>
        ) : (
          <details className="surface group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2.5 rounded-[1rem] px-4 text-sm font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
              <ScanLine aria-hidden="true" className="size-[19px] shrink-0 text-primary" />
              Converter uma foto com IA
              <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid gap-2.5 border-t border-border px-4 pt-3.5 pb-4 text-sm">
              <p className="leading-6 text-muted-foreground">Anexe a foto à ferramenta de IA e cole o prompt. Depois cole o JSON gerado aqui.</p>
              <Label htmlFor="transfer-prompt">Prompt completo</Label>
              <textarea
                ref={promptField} id="transfer-prompt" readOnly value={listTransferPrompt}
                className="min-h-44 w-full min-w-0 rounded-lg border border-input bg-muted/65 p-2.5 font-mono text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => void copyPrompt()}>
                  <Copy aria-hidden="true" />
                  Copiar prompt
                </Button>
                <span role="status" className="text-xs text-muted-foreground">{copyStatus}</span>
              </div>
            </div>
          </details>
        )}
      </div>
    </section>
  )
}
