import { format } from "date-fns"
import { ru } from "date-fns/locale"
import { isCalendarTaskDueOnlyOnDay } from "./calendar.ts"
import { dateTimeLocalDateKey } from "./dates.ts"
import type { Task } from "./types"

/** Task fields used by the calendar, including generated recurrence occurrences. */
export type CalendarTask = Task & {
  virtualOccurrence?: boolean
  recurrenceSeriesId?: string
}

export type TaskMinutes = { start: number; end: number }

const MINUTES_PER_DAY = 24 * 60

export function canDragCalendarTask(task: CalendarTask): boolean {
  return !task.virtualOccurrence || Boolean(task.recurrenceParentId && task.occurrenceDate)
}

export function localTimeLabel(minutes: number): string {
  const normalized = Math.max(0, Math.min(MINUTES_PER_DAY, minutes))
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`
}

/**
 * Resolve the visible time block for a calendar day. Blocks are clipped at
 * midnight so a late or overnight task never overflows the 24-hour grid.
 */
export function taskMinutes(task: Task, day?: string): TaskMinutes | null {
  if (!task.startAt || task.allDay || (day && isCalendarTaskDueOnlyOnDay(task, day))) return null

  const start = new Date(task.startAt)
  if (Number.isNaN(start.getTime())) return null

  const startMin = start.getHours() * 60 + start.getMinutes()
  const minimumEnd = Math.min(startMin + 15, MINUTES_PER_DAY)
  let endMin = Math.min(startMin + 60, MINUTES_PER_DAY)

  if (task.endAt) {
    const end = new Date(task.endAt)
    if (!Number.isNaN(end.getTime())) {
      endMin = end.toDateString() === start.toDateString()
        ? end.getHours() * 60 + end.getMinutes()
        : MINUTES_PER_DAY
      endMin = Math.max(minimumEnd, endMin)
    }
  }

  return { start: startMin, end: Math.min(MINUTES_PER_DAY, endMin) }
}

export function isTaskOnDay(task: Task, day: string): boolean {
  if (task.deletedAt || task.archived) return false
  return task.scheduledDate === day ||
    task.dueDate === day ||
    dateTimeLocalDateKey(task.startAt) === day
}

export function formatRange(start: number, end: number): string {
  return `${localTimeLabel(start)} - ${localTimeLabel(end)}`
}

export function monthName(year: number, month: number): string {
  return format(new Date(year, month, 1), "LLLL", { locale: ru })
}

type CalendarDayScrollPosition = {
  currentScrollLeft: number
  targetLeft: number
  targetRight: number
  containerLeft: number
  containerRight: number
  stickyColumnWidth: number
  maxScrollLeft: number
}

/** Keep a selected day visible without scrolling it underneath the sticky time column. */
export function getCalendarDayScrollLeft({
  currentScrollLeft,
  targetLeft,
  targetRight,
  containerLeft,
  containerRight,
  stickyColumnWidth,
  maxScrollLeft,
}: CalendarDayScrollPosition): number {
  const visibleLeft = containerLeft + Math.max(0, stickyColumnWidth)
  const adjustment = targetLeft < visibleLeft
    ? targetLeft - visibleLeft
    : targetRight > containerRight
      ? targetRight - containerRight
      : 0
  const maximum = Math.max(0, maxScrollLeft)
  return Math.max(0, Math.min(maximum, currentScrollLeft + adjustment))
}


/** Shared priority class names used by calendar event chips and time blocks. */
export const PRIORITY_COLOR: Record<string, string> = {
  none: "nexora-calendar-priority-none",
  low: "nexora-calendar-priority-low",
  medium: "nexora-calendar-priority-medium",
  high: "nexora-calendar-priority-high",
  critical: "nexora-calendar-priority-critical",
}
