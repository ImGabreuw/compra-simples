import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import type { ProductNameSource } from "../../application/analytics.ts"
import { suggestProductNames, type ProductSuggestion, type ProductSuggestionIndex } from "../../application/product-suggestions.ts"
import { cn } from "../lib/utils.ts"
import { Input } from "./ui/input.tsx"

type ProductNameInputProps = {
  value: string
  index: ProductSuggestionIndex
  onChange: (value: string, source: ProductNameSource) => void
  onSuggestionsShown: () => void
}

export function ProductNameInput({ value, index, onChange, onSuggestionsShown }: ProductNameInputProps) {
  const popupId = useId()
  const field = useRef<HTMLInputElement>(null)
  const [showOptions, setShowOptions] = useState(false)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const suggestions = useMemo(() => suggestProductNames(index, value), [index, value])
  const open = showOptions && !composing && suggestions.length > 0
  const activeIndex = open ? suggestions.findIndex(option => option.key === activeKey) : -1
  const activeOptionId = activeIndex < 0 ? undefined : `${popupId}-${activeIndex}`

  useEffect(() => {
    if (open) onSuggestionsShown()
  }, [onSuggestionsShown, open])

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" })
  }, [activeOptionId])

  function close() {
    setShowOptions(false)
    setActiveKey(null)
  }

  function select(option: ProductSuggestion) {
    onChange(option.name, "suggestion")
    field.current?.focus({ preventScroll: true })
    close()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composing || event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === "Enter") event.preventDefault()
      return
    }
    if (event.key === "Escape" && open) {
      event.preventDefault()
      close()
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault()
      select(suggestions[activeIndex])
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestions.length > 0) {
      event.preventDefault()
      const next = event.key === "ArrowDown"
        ? Math.min(activeIndex + 1, suggestions.length - 1)
        : activeIndex < 0 ? suggestions.length - 1 : Math.max(activeIndex - 1, 0)
      setShowOptions(true)
      setActiveKey(suggestions[next].key)
    }
  }

  return (
    <div className="relative min-w-0">
      <Input ref={field} id="product-name" name="name" placeholder="Ex. Ovos" required autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? popupId : undefined} aria-activedescendant={activeOptionId}
        value={value}
        onFocus={() => setShowOptions(true)} onBlur={close} onKeyDown={onKeyDown}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
        onChange={event => {
          onChange(event.currentTarget.value, "typed")
          setActiveKey(null)
          setShowOptions(true)
        }} />
      {open && (
        <ul id={popupId} role="listbox" aria-label="Sugestões de produtos"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-52 overflow-y-auto overscroll-contain rounded-lg border border-border bg-card p-1 shadow-lg">
          {suggestions.map((option, position) => (
            <li key={option.key} id={`${popupId}-${position}`} role="option" aria-selected={position === activeIndex}
              className={cn("flex min-h-11 cursor-pointer items-center rounded-md px-3 py-2 text-sm break-all hover:bg-accent",
                position === activeIndex && "bg-accent text-accent-foreground")}
              onMouseDown={event => event.preventDefault()} onClick={() => select(option)}>
              {option.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
