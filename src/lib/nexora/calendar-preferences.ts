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


/** Visible hour range for the calendar time grid. Defaults to 06:00–22:00. */
export function normalizeCalendarTimeRange(
  startValue: unknown,
  endValue: unknown,
): { startHour: number; endHour: number } {
  const startHour = typeof startValue === "number" &&
      Number.isInteger(startValue) &&
      startValue >= 0 &&
      startValue <= 23
    ? startValue
    : 6
  const endHour = typeof endValue === "number" &&
      Number.isInteger(endValue) &&
      endValue >= 1 &&
      endValue <= 24
    ? endValue
    : 22

  return endHour > startHour
    ? { startHour, endHour }
    : { startHour: 6, endHour: 22 }
}

/** Visibility filters are enabled by default for profiles created before they were persisted. */
export function normalizeCalendarVisibilityPreferences(value: {
  calendarShowDue?: unknown
  calendarShowScheduled?: unknown
  calendarShowWeekends?: unknown
  calendarShowTimeEntries?: unknown
} | null | undefined): {
  showDue: boolean
  showScheduled: boolean
  showWeekends: boolean
  showTimeEntries: boolean
} {
  return {
    showDue: typeof value?.calendarShowDue === "boolean" ? value.calendarShowDue : true,
    showScheduled: typeof value?.calendarShowScheduled === "boolean" ? value.calendarShowScheduled : true,
    showWeekends: typeof value?.calendarShowWeekends === "boolean" ? value.calendarShowWeekends : true,
    showTimeEntries: typeof value?.calendarShowTimeEntries === "boolean" ? value.calendarShowTimeEntries : true,
  }
}
