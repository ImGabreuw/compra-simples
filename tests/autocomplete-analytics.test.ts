import assert from "node:assert/strict"
import { test } from "node:test"
import { projectGa4Event } from "../src/infrastructure/analytics/ga4-events.ts"
import { interactionEventVersion } from "../src/infrastructure/indexeddb/analytics-outbox.ts"

test("autocomplete telemetry projects only the submission source and suggestion visibility", () => {
  for (const [source, suggestionsAvailable] of [["suggestion", true], ["typed", true], ["typed", false]] as const) {
    const event = {
      name: "product_name_submitted",
      source,
      suggestionsAvailable,
      productName: "Pão francês",
      query: "pao",
      key: "pão francês",
    } as const
    const packet = { event, occurredAt: 500, schemaVersion: interactionEventVersion } as const

    assert.deepEqual(projectGa4Event(packet, 0, 1000), {
      value: {
        name: "product_name_submitted",
        params: {
          schema_version: interactionEventVersion,
          delay_band: "under_1m",
          name_source: source,
          suggestions_available: suggestionsAvailable ? 1 : 0,
        },
      },
    })
  }
})
