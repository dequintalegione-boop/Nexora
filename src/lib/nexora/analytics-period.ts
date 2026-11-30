import { addDays, isoDate, parseISODate, startOfWeek } from "./dates.ts"

export type AnalyticsPeriod = "day" | "week" | "month" | "quarter" | "year" | "custom"

export interface AnalyticsPeriodRange {
  period: AnalyticsPeriod
  start: string
  end: string
  previousStart: string
  previousEnd: string
  days: number
}

export interface ShiftedAnalyticsPeriod {
  anchorDate: string
  customStart: string
  customEnd: string
}

function isValidDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = parseISODate(value)
  return isoDate(parsed) === value
}

function monthStart(value: string): string {
  const date = parseISODate(value)
  return isoDate(new Date(date.getFullYear(), date.getMonth(), 1))
}

function monthEnd(value: string): string {
  const date = parseISODate(value)
  return isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0))
}

function addMonthsClamped(value: string, amount: number): string {
  const date = parseISODate(value)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + amount)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return isoDate(date)
}

function daysBetweenInclusive(start: string, end: string): number {
  const from = parseISODate(start)
  const to = parseISODate(end)
  return Math.max(1, Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
    Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86_400_000) + 1)
}

/** Build the selected and immediately preceding comparable date ranges. */
export function getAnalyticsPeriodRange(
  period: AnalyticsPeriod,
  anchorDate: string,
  weekStartsOn: 0 | 1,
  customStart?: string,
  customEnd?: string,
): AnalyticsPeriodRange {
  const anchor = isValidDate(anchorDate) ? anchorDate : isoDate()
  let start = anchor
  let end = anchor
  let previousStart = addDays(anchor, -1)
  let previousEnd = previousStart

  if (period === "week") {
    start = startOfWeek(anchor, weekStartsOn)
    end = addDays(start, 6)
    previousStart = addDays(start, -7)
    previousEnd = addDays(start, -1)
  } else if (period === "month") {
    start = monthStart(anchor)
    end = monthEnd(anchor)
    const previousMonth = addMonthsClamped(start, -1)
    previousStart = monthStart(previousMonth)
    previousEnd = monthEnd(previousMonth)
  } else if (period === "quarter") {
    const date = parseISODate(anchor)
    const firstMonth = Math.floor(date.getMonth() / 3) * 3
    start = isoDate(new Date(date.getFullYear(), firstMonth, 1))
    end = isoDate(new Date(date.getFullYear(), firstMonth + 3, 0))
    const previousQuarter = addMonthsClamped(start, -3)
    const previousDate = parseISODate(previousQuarter)
    const previousMonth = Math.floor(previousDate.getMonth() / 3) * 3
    previousStart = isoDate(new Date(previousDate.getFullYear(), previousMonth, 1))
    previousEnd = isoDate(new Date(previousDate.getFullYear(), previousMonth + 3, 0))
  } else if (period === "year") {
    const date = parseISODate(anchor)
    start = isoDate(new Date(date.getFullYear(), 0, 1))
    end = isoDate(new Date(date.getFullYear(), 12, 0))
    previousStart = isoDate(new Date(date.getFullYear() - 1, 0, 1))
    previousEnd = isoDate(new Date(date.getFullYear() - 1, 12, 0))
  } else if (period === "custom") {
    const first = isValidDate(customStart) ? customStart : anchor
    const second = isValidDate(customEnd) ? customEnd : first
    start = first <= second ? first : second
    end = first <= second ? second : first
    const days = daysBetweenInclusive(start, end)
    previousStart = addDays(start, -days)
    previousEnd = addDays(start, -1)
  }

  return {
    period,
    start,
    end,
    previousStart,
    previousEnd,
    days: daysBetweenInclusive(start, end),
  }
}

/** Move the selected period while preserving its type and custom range length. */
export function shiftAnalyticsPeriod(
  period: AnalyticsPeriod,
  anchorDate: string,
  direction: -1 | 1,
  weekStartsOn: 0 | 1,
  customStart?: string,
  customEnd?: string,
): ShiftedAnalyticsPeriod {
  const range = getAnalyticsPeriodRange(period, anchorDate, weekStartsOn, customStart, customEnd)

  if (period === "custom") {
    return {
      anchorDate: addDays(range.start, direction * range.days),
      customStart: addDays(range.start, direction * range.days),
      customEnd: addDays(range.end, direction * range.days),
    }
  }

  if (period === "day") {
    const next = addDays(range.start, direction)
    return { anchorDate: next, customStart: next, customEnd: next }
  }
  if (period === "week") {
    const next = addDays(range.start, direction * 7)
    return { anchorDate: next, customStart: next, customEnd: next }
  }
  if (period === "month") {
    const next = addMonthsClamped(range.start, direction)
    return { anchorDate: next, customStart: next, customEnd: next }
  }
  if (period === "quarter") {
    const next = addMonthsClamped(range.start, direction * 3)
    return { anchorDate: next, customStart: next, customEnd: next }
  }

  const next = addMonthsClamped(range.start, direction * 12)
  return { anchorDate: next, customStart: next, customEnd: next }
}
