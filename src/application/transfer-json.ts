export class TransferError extends Error {}

export const transferLimits = { backup: 8 * 1024 * 1024, list: 512 * 1024 }

export function invalid(path: string, message: string): never {
  throw new TransferError(`${path}: ${message}`)
}

export function checkTransferSize(format: keyof typeof transferLimits, size: number) {
  if (size > transferLimits[format]) {
    const limit = format === "backup" ? "8 MiB" : "512 KiB"
    throw new TransferError(`O JSON excede o limite de ${limit}.`)
  }
}

export function encodeTransfer(format: keyof typeof transferLimits, value: unknown): string {
  const text = JSON.stringify(value)
  checkTransferSize(format, new TextEncoder().encode(text).length)
  return text
}

// Keep decimal tokens separate from integers. JSON.parse can round a decimal
// into a safe integer, and silently drops duplicate object keys.
export class DecimalToken {
  readonly source: string

  constructor(source: string) {
    this.source = source
  }
}

export function parseTransfer(format: keyof typeof transferLimits, text: string): unknown {
  checkTransferSize(format, new TextEncoder().encode(text).length)
  const token = /[\t\n\r ]*("[^"\\]*(?:\\[\s\S][^"\\]*)*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[\[\]{},:])/y
  let next = ""
  let offset = 0
  function advance() {
    token.lastIndex = offset
    const match = token.exec(text)
    next = match?.[1] ?? ""
    if (match) offset = token.lastIndex
  }
  const at = (value: string) => next === value
  function take(expected?: string) {
    const current = next
    if (!current || (expected !== undefined && current !== expected)) {
      throw new TransferError("O conteúdo precisa ser JSON válido.")
    }
    advance()
    return current
  }
  function string(value: string) {
    if (!value.startsWith('"')) throw new TransferError("O conteúdo precisa ser JSON válido.")
    try { return JSON.parse(value) as string } catch {
      throw new TransferError("O conteúdo precisa ser JSON válido.")
    }
  }
  function read(path: string, depth: number): unknown {
    if (depth > 12) invalid(path, "estrutura profunda demais")
    if (at("{")) {
      take("{")
      const object: Record<string, unknown> = Object.create(null)
      if (!at("}")) {
        while (true) {
          const key = string(take())
          const field = path + "." + key
          if (Object.hasOwn(object, key)) invalid(field, "campo repetido")
          take(":")
          object[key] = read(field, depth + 1)
          if (!at(",")) break
          take(",")
        }
      }
      take("}")
      return object
    }
    if (at("[")) {
      take("[")
      const array: unknown[] = []
      if (!at("]")) {
        while (true) {
          array.push(read(`${path}[${array.length}]`, depth + 1))
          if (!at(",")) break
          take(",")
        }
      }
      take("]")
      return array
    }
    const value = take()
    if (value.startsWith('"')) return string(value)
    if (value === "true") return true
    if (value === "false") return false
    if (value === "null") return null
    if (/^-?\d+$/.test(value)) {
      const number = Number(value)
      return Number.isSafeInteger(number) ? number : new DecimalToken(value)
    }
    if (/^-?\d/.test(value)) return new DecimalToken(value)
    return invalid(path, "valor JSON inválido")
  }

  advance()
  const value = read("$", 0)
  if (next || /[^\t\n\r ]/.test(text.slice(offset))) throw new TransferError("Há conteúdo depois do JSON.")
  return value
}
