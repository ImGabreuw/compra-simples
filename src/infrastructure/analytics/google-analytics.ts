import type { Analytics } from "../../application/analytics.ts"
import { claimProjection, queueInteraction } from "../indexeddb/analytics-outbox.ts"
import { projectGa4Event, type Ga4Event } from "./ga4-events.ts"

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...command: unknown[]) => void
  }
}

export function createGoogleAnalytics(measurementId: string, appBase: string, debug = false) {
  const pageLocation = new URL(appBase, window.location.origin).href
  const tagParams = {
    page_location: pageLocation,
    page_referrer: "",
    page_title: "Compra Simples",
  }
  window.dataLayer ??= []
  function gtag(..._command: unknown[]) {
    window.dataLayer?.push(arguments)
  }
  window.gtag = gtag
  gtag("js", new Date())
  gtag("config", measurementId, { ...tagParams, send_page_view: false })

  let ready = false
  let loading = false
  let retryAfter = 0
  let flushing = false
  let requested = false

  function send(event: Ga4Event) {
    const parameters = Object.fromEntries(Object.entries(event.params).filter(([, value]) => value !== undefined))
    gtag("event", event.name, {
      ...tagParams,
      ...parameters,
      send_to: measurementId,
      ...(debug ? { debug_mode: true } : {}),
    })
  }

  function loadTag() {
    if (loading || Date.now() < retryAfter) return
    loading = true
    const script = document.createElement("script")
    script.async = true
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId)
    script.onload = () => {
      ready = true
      flush()
    }
    script.onerror = () => {
      loading = false
      retryAfter = Date.now() + 60_000
      script.remove()
    }
    document.head.append(script)
  }

  function wake() {
    if (document.visibilityState === "visible") flush()
  }

  function flush() {
    if (!navigator.onLine) return
    if (!ready) {
      try {
        loadTag()
      } catch {
        loading = false
        retryAfter = Date.now() + 60_000
        console.warn("Compra Simples analytics: could not load Google tag")
      }
      return
    }
    requested = true
    if (flushing) return
    flushing = true
    void drain().catch(() => {
      requested = false
      console.warn("Compra Simples analytics: could not drain outbox")
    }).finally(() => {
      flushing = false
      if (requested) flush()
    })
  }

  async function drain() {
    while (requested && navigator.onLine) {
      requested = false
      while (navigator.onLine) {
        const projection = await claimProjection(projectGa4Event)
        if (!projection) break
        if (projection.value) send(projection.value)
      }
    }
  }

  const analytics: Analytics = {
    track(event) {
      void queueInteraction(event).then(flush, () => console.warn("Compra Simples analytics: could not queue interaction"))
    },
  }
  window.addEventListener("online", flush)
  window.addEventListener("focus", wake)
  document.addEventListener("visibilitychange", wake)
  flush()
  return { analytics, flush }
}
