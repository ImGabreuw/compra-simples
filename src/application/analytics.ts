export type AnalyticsScreen = "list" | "shopping" | "review" | "history" | "receipt"
export type ReviewBlocker = "nothing_marked" | "missing_price" | "invalid_details"
export type ProductNameSource = "typed" | "suggestion"

export type InteractionEvent =
  | { name: "shopping_stage_viewed"; screen: AnalyticsScreen; previousScreen?: AnalyticsScreen }
  | { name: "review_blocker_shown"; reason: ReviewBlocker }
  | { name: "saved_list_opened"; kind: "draft" | "archived" | "completed" }
  | { name: "shopping_action_failed"; screen?: AnalyticsScreen; reason: "validation" | "storage" }
  | { name: "product_name_submitted"; source: ProductNameSource; suggestionsAvailable: boolean }

export interface Analytics {
  track(event: InteractionEvent): void
}

export const disabledAnalytics: Analytics = { track() {} }
