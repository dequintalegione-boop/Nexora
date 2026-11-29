import type { CalendarViewMode } from "./types"

const CALENDAR_VIEWS: readonly CalendarViewMode[] = [
  "year",
  "month",
  "week",
  "days",
  "day",
  "list",
  "agenda",
]

/** Keep restored calendar navigation inside the set of supported views. */
export function normalizeCalendarView(value: unknown): CalendarViewMode {
  return typeof value === "string" && CALENDAR_VIEWS.includes(value as CalendarViewMode)
    ? (value as CalendarViewMode)
    : "week"
}

/** The custom multi-day view supports between two and ten days. */
export function normalizeCalendarDayCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 3
  return Math.max(2, Math.min(10, Math.round(value)))
}
