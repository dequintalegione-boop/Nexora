import { addDays, format } from "date-fns"
import { ru } from "date-fns/locale"
import { getCalendarCreatePatch, getCalendarDayDropPatch, getCalendarDropPatch, isCalendarTaskDueOnlyOnDay } from "./calendar.ts"
import { dateTimeLocalDateKey } from "./dates.ts"
import type { CalendarEventColorMode, Task } from "./types"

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

export type CalendarDirectionProject = { id: string; directionId?: string }

/**
 * Match a task to a direction. An explicit task direction takes precedence;
 * otherwise a task inherits the direction of any linked project.
 */
export function calendarTaskMatchesDirection(
  task: Pick<Task, "directionId" | "projectId" | "projectIds">,
  directionId: string,
  projects: readonly CalendarDirectionProject[],
): boolean {
  if (!directionId) return true
  if (task.directionId) return task.directionId === directionId

  const linkedProjectIds = new Set([task.projectId, ...(task.projectIds ?? [])].filter(
    (id): id is string => Boolean(id),
  ))
  return projects.some((project) =>
    linkedProjectIds.has(project.id) && project.directionId === directionId,
  )
}

export function formatRange(start: number, end: number): string {
  return `${localTimeLabel(start)} - ${localTimeLabel(end)}`
}

const calendarDurationFormatter = new Intl.NumberFormat("ru", {
  style: "unit",
  unit: "minute",
  unitDisplay: "long",
})

const calendarHourFormatter = new Intl.NumberFormat("ru", {
  style: "unit",
  unit: "hour",
  unitDisplay: "long",
})

export function formatCalendarDuration(start: number, end: number): string {
  const duration = end - start
  if (!Number.isFinite(duration) || duration < 60) {
    return calendarDurationFormatter.format(duration)
  }
  const hours = Math.floor(duration / 60)
  const minutes = duration % 60
  const hourLabel = calendarHourFormatter.format(hours)
  return minutes === 0 ? hourLabel : `${hourLabel} ${calendarDurationFormatter.format(minutes)}`
}

/** Native-style anchoring: flip at an edge, then keep the entire menu in the viewport. */
export function getCalendarContextMenuPosition(x: number, y: number, width: number, height: number, viewportWidth: number, viewportHeight: number) {
  const gap = 8
  const left = x + width <= viewportWidth - gap ? x : x - width
  const top = y + height <= viewportHeight - gap ? y : y - height
  return {
    left: Math.max(gap, Math.min(left, viewportWidth - width - gap)),
    top: Math.max(gap, Math.min(top, viewportHeight - height - gap)),
  }
}

/** A paste creates a standalone planned task, not a series or a historical completion. */
export function getCalendarPasteTask(task: Task, day: string, minutes: number | null): Partial<Task> & { title: string } {
  const schedule = minutes === null ? { scheduledDate: day, allDay: true }
    : task.allDay || !task.startAt ? getCalendarCreatePatch(day, minutes)
    : getCalendarDropPatch(task, day, minutes)
  return {
    title: task.title, description: task.description, notes: task.notes,
    status: "planned", priority: task.priority, calendarColor: task.calendarColor,
    projectId: task.projectId, projectIds: task.projectIds, directionId: task.directionId,
    tags: task.tags, contexts: task.contexts, estimatedMinutes: task.estimatedMinutes,
    ...schedule,
  }
}

export function monthName(year: number, month: number): string {
  return format(new Date(year, month, 1), "LLLL", { locale: ru })
}

export type CalendarQuickCreateRange = { start: number; duration: number }

/** Choose a default new-task slot that stays inside the configured visible hours. */
export function getCalendarQuickCreateRange(
  nowMinutes: number,
  isToday: boolean,
  startHour: number,
  endHour: number,
  snapMinutes: number,
): CalendarQuickCreateRange {
  const step = [15, 30, 60].includes(snapMinutes) ? snapMinutes : 15
  const firstSlot = Math.max(0, Math.min(24 * 60 - step, Math.floor(startHour) * 60))
  const endOfRange = Math.max(firstSlot + step, Math.min(24 * 60, Math.floor(endHour) * 60))
  const preferredStart = isToday && Number.isFinite(nowMinutes)
    ? (Math.floor(nowMinutes / 60) + 1) * 60
    : 9 * 60
  const start = Math.max(firstSlot, Math.min(endOfRange - step, preferredStart))
  return { start, duration: Math.min(60, endOfRange - start) }
}

export type CalendarKeyboardMoveTarget = { day: string; minutes: number }

/** Resolve Ctrl/Cmd+Arrow task movement while preserving its duration and day bounds. */
export function getCalendarKeyboardMoveTarget(
  day: string,
  startMinutes: number,
  durationMinutes: number,
  key: string,
  ctrlKey: boolean,
  shiftKey = false,
  altKey = false,
  stepMinutes = 15,
  metaKey = false,
): CalendarKeyboardMoveTarget | null {
  if ((!ctrlKey && !metaKey) || (ctrlKey && metaKey) || shiftKey || altKey || stepMinutes <= 0) return null
  if (!Number.isFinite(startMinutes) || !Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > MINUTES_PER_DAY) return null
  const date = new Date(`${day}T12:00:00`)
  if (!Number.isFinite(date.getTime()) || format(date, "yyyy-MM-dd") !== day) return null

  if (key === "ArrowLeft" || key === "ArrowRight") {
    const offset = key === "ArrowLeft" ? -1 : 1
    return { day: format(addDays(date, offset), "yyyy-MM-dd"), minutes: startMinutes }
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    const offset = key === "ArrowUp" ? -stepMinutes : stepMinutes
    const latestStart = MINUTES_PER_DAY - durationMinutes
    return { day, minutes: Math.max(0, Math.min(latestStart, startMinutes + offset)) }
  }
  return null
}

/** Resolve Ctrl/Cmd+ArrowLeft/Right movement for date-based calendar task chips. */
export function getCalendarKeyboardDayMoveTarget(
  day: string,
  key: string,
  ctrlKey: boolean,
  shiftKey = false,
  altKey = false,
  metaKey = false,
): string | null {
  if ((!ctrlKey && !metaKey) || (ctrlKey && metaKey) || shiftKey || altKey) return null
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null
  const date = new Date(`${day}T12:00:00`)
  if (!Number.isFinite(date.getTime()) || format(date, "yyyy-MM-dd") !== day) return null
  return format(addDays(date, key === "ArrowLeft" ? -1 : 1), "yyyy-MM-dd")
}

/** Build the same schedule/deadline patch for keyboard movement in date-based views. */
export function getCalendarKeyboardTaskMovePatch(
  task: CalendarTask,
  day: string,
  targetDay: string,
): Partial<Task> {
  return isCalendarTaskDueOnlyOnDay(task, day)
    ? { dueDate: targetDay }
    : getCalendarDayDropPatch(task, targetDay)
}

export type CalendarKeyboardSlot = { day: string; minutes: number }

/** Move focus between timed calendar slots without adding every slot to the Tab order. */
export function getCalendarKeyboardSlotTarget(
  days: readonly string[],
  day: string,
  minutes: number,
  key: string,
  slotStart: number,
  slotEnd: number,
  snapMinutes: number,
): CalendarKeyboardSlot | null {
  const dayIndex = days.indexOf(day)
  if (dayIndex < 0 || snapMinutes <= 0 || slotEnd <= slotStart) return null
  if (minutes < slotStart || minutes >= slotEnd || (minutes - slotStart) % snapMinutes !== 0) return null

  if (key === "ArrowUp") {
    return minutes - snapMinutes >= slotStart ? { day, minutes: minutes - snapMinutes } : null
  }
  if (key === "ArrowDown") {
    return minutes + snapMinutes < slotEnd ? { day, minutes: minutes + snapMinutes } : null
  }
  if (key === "ArrowLeft") {
    return dayIndex > 0 ? { day: days[dayIndex - 1], minutes } : null
  }
  if (key === "ArrowRight") {
    return dayIndex < days.length - 1 ? { day: days[dayIndex + 1], minutes } : null
  }
  return null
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



const CALENDAR_PRIORITY_HEX: Record<string, string> = {
  none: "#ededed",
  low: "#7ab8ff",
  medium: "#f5a623",
  high: "#ff8a1f",
  critical: "#ee2d3d",
}

const CALENDAR_STATUS_HEX: Record<string, string> = {
  inbox: "#94a3b8",
  planned: "#60a5fa",
  in_progress: "#a78bfa",
  waiting: "#fbbf24",
  done: "#34d399",
  cancelled: "#64748b",
}

const CALENDAR_EVENT_PALETTE = [
  "#60a5fa",
  "#a78bfa",
  "#34d399",
  "#f59e0b",
  "#f472b6",
  "#22d3ee",
  "#fb7185",
  "#a3e635",
] as const

function stableCalendarColorIndex(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0
  }
  return hash % CALENDAR_EVENT_PALETTE.length
}

/** Normalize persisted calendar color preferences; unknown values fall back safely. */
export function normalizeCalendarEventColorMode(value: unknown): CalendarEventColorMode {
  return value === "status" || value === "project" ? value : "priority"
}

/** Stable color for a priority, status or project identifier. */
export function getCalendarEventValueColor(value: string, mode: CalendarEventColorMode): string {
  if (mode === "priority") {
    return Object.prototype.hasOwnProperty.call(CALENDAR_PRIORITY_HEX, value)
      ? CALENDAR_PRIORITY_HEX[value]
      : CALENDAR_EVENT_PALETTE[stableCalendarColorIndex(value)]
  }

  if (mode === "status") {
    return Object.prototype.hasOwnProperty.call(CALENDAR_STATUS_HEX, value)
      ? CALENDAR_STATUS_HEX[value]
      : CALENDAR_EVENT_PALETTE[stableCalendarColorIndex(value)]
  }

  return CALENDAR_EVENT_PALETTE[stableCalendarColorIndex(value)]
}

/** Stable event color for the selected calendar display mode. */
export function getCalendarEventColor(
  task: Pick<Task, "priority" | "status" | "projectId" | "projectIds" | "calendarColor">,
  mode: CalendarEventColorMode = "priority",
): string {
  if (typeof task.calendarColor === "string" && /^#[0-9a-f]{6}$/i.test(task.calendarColor)) return task.calendarColor
  if (mode === "priority") return getCalendarEventValueColor(task.priority, mode)
  if (mode === "status") return getCalendarEventValueColor(task.status, mode)

  const projectId = task.projectId ?? task.projectIds?.[0]
  return projectId ? getCalendarEventValueColor(projectId, mode) : "#94a3b8"
}

/** Shared priority class names used by calendar event chips and time blocks. */
export const PRIORITY_COLOR: Record<string, string> = {
  none: "nexora-calendar-priority-none",
  low: "nexora-calendar-priority-low",
  medium: "nexora-calendar-priority-medium",
  high: "nexora-calendar-priority-high",
  critical: "nexora-calendar-priority-critical",
}
