import { dateTimeLocalDateKey, isoDate } from "./dates.ts"
import type { Task, TimeSession } from "./types"

function localDateTime(day: string, minutes: number): string {
  const date = new Date(`${day}T00:00:00`)
  date.setMinutes(minutes)
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
  return `${datePart}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

/** True when this date contains only the task deadline, not its scheduled time block. */
export function isCalendarTaskDueOnlyOnDay(
  task: Pick<Task, "dueDate" | "scheduledDate" | "startAt">,
  day: string,
): boolean {
  return task.dueDate === day &&
    task.scheduledDate !== day &&
    dateTimeLocalDateKey(task.startAt) !== day
}

/** Count each visible task once per calendar date, even when schedule and deadline coincide. */
export function getCalendarDayTaskCounts(tasks: readonly Task[]): Map<string, number> {
  const counts = new Map<string, number>()
  const seenTaskIds = new Set<string>()

  for (const task of tasks) {
    if (seenTaskIds.has(task.id) || task.archived || task.deletedAt) continue
    seenTaskIds.add(task.id)

    const taskDays = new Set(
      [task.scheduledDate, dateTimeLocalDateKey(task.startAt), task.dueDate]
        .filter((day): day is string => Boolean(day)),
    )
    for (const day of taskDays) {
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
  }

  return counts
}

export function getCalendarTaskTime(task: Task, day?: string): string | undefined {
  if (!task.startAt || (day && isCalendarTaskDueOnlyOnDay(task, day))) return undefined
  const date = new Date(task.startAt)
  if (Number.isNaN(date.getTime())) return undefined
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

/** Move a task to a calendar slot while preserving its existing duration. */
export function getCalendarDropPatch(task: Task, day: string, startMinutes: number): Partial<Task> {
  const oldStart = task.startAt ? new Date(task.startAt) : null
  const oldEnd = task.endAt ? new Date(task.endAt) : null
  const oldDuration = oldStart && oldEnd
    ? Math.round((oldEnd.getTime() - oldStart.getTime()) / 60000)
    : 60
  const duration = Number.isFinite(oldDuration) && oldDuration > 0
    ? Math.min(oldDuration, 24 * 60)
    : 60
  // Calendar time blocks are confined to one local day. Keep the whole block
  // visible instead of allowing touch/month-view drops to spill into tomorrow.
  const requestedStart = Number.isFinite(startMinutes) ? Math.round(startMinutes) : 0
  const start = Math.max(0, Math.min(24 * 60 - duration, requestedStart))
  const startAt = localDateTime(day, start)
  const endAt = localDateTime(day, start + duration)
  return {
    scheduledDate: day,
    startAt,
    endAt,
    allDay: false,
  }
}

/** Move a task to a date cell, retaining its time when it has a time block. */
export function getCalendarDayDropPatch(task: Task, day: string): Partial<Task> {
  const time = getCalendarTaskTime(task)
  if (time && !task.allDay) {
    const [hours, minutes] = time.split(":").map(Number)
    return getCalendarDropPatch(task, day, hours * 60 + minutes)
  }
  return { scheduledDate: day }
}


export interface CalendarTimedRange {
  id: string
  start: number
  end: number
}

export interface CalendarTimedLayout extends CalendarTimedRange {
  column: number
  columns: number
  leftPercent: number
  widthPercent: number
}

/**
 * Places intersecting time blocks side-by-side. Adjacent blocks (end === start)
 * are allowed to reuse a column, so back-to-back tasks keep the full width.
 */
export function layoutCalendarEvents(
  ranges: readonly CalendarTimedRange[],
): CalendarTimedLayout[] {
  const valid = ranges
    .filter((range) =>
      Number.isFinite(range.start) &&
      Number.isFinite(range.end) &&
      range.end > range.start
    )
    .map((range) => ({ ...range }))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id))

  const result: CalendarTimedLayout[] = []
  let cluster: Array<CalendarTimedRange & { column: number }> = []
  let clusterEnd = Number.NEGATIVE_INFINITY

  const flush = () => {
    if (cluster.length === 0) return
    const columns = Math.max(1, ...cluster.map((item) => item.column + 1))
    for (const item of cluster) {
      result.push({
        id: item.id,
        start: item.start,
        end: item.end,
        column: item.column,
        columns,
        leftPercent: (item.column / columns) * 100,
        widthPercent: 100 / columns,
      })
    }
    cluster = []
    clusterEnd = Number.NEGATIVE_INFINITY
  }

  const laneEnds: number[] = []
  for (const range of valid) {
    if (cluster.length > 0 && range.start >= clusterEnd) {
      flush()
      laneEnds.length = 0
    }

    let column = laneEnds.findIndex((end) => end <= range.start)
    if (column === -1) {
      column = laneEnds.length
      laneEnds.push(range.end)
    } else {
      laneEnds[column] = range.end
    }
    cluster.push({ ...range, column })
    clusterEnd = Math.max(clusterEnd, range.end)
  }

  flush()
  return result
}

export type CalendarCreateRange = { start: number; end: number }

/** Resolve the same snapped range used when a quick-create slot is saved. */
export function getCalendarCreateRange(startMinutes: number, durationMinutes = 60): CalendarCreateRange {
  const start = Math.max(0, Math.min(23 * 60 + 45, Math.round(startMinutes / 15) * 15))
  const duration = Math.max(15, Math.min(24 * 60 - start, Math.round(durationMinutes / 15) * 15))
  return { start, end: start + duration }
}

/** Create a scheduled time block from a selected calendar slot. */
export function getCalendarCreatePatch(
  day: string,
  startMinutes: number,
  durationMinutes = 60,
): Partial<Task> {
  const range = getCalendarCreateRange(startMinutes, durationMinutes)
  return {
    scheduledDate: day,
    startAt: localDateTime(day, range.start),
    endAt: localDateTime(day, range.end),
    allDay: false,
  }
}

/** Calculate a snapped resize preview while keeping a task inside its local day. */
export function getCalendarResizeRange(
  startMinutes: number,
  endMinutes: number,
  edge: "start" | "end",
  deltaSteps: number,
  stepMinutes = 15,
): { start: number; end: number } {
  const step = Math.max(1, Math.min(24 * 60, Math.round(stepMinutes)))
  const steps = Number.isFinite(deltaSteps) ? Math.round(deltaSteps) : 0
  const start = Math.max(0, Math.min(24 * 60 - step, Math.round(startMinutes / step) * step))
  const end = Math.max(start + step, Math.min(24 * 60, Math.round(endMinutes / step) * step))

  if (edge === "start") {
    return {
      start: Math.max(0, Math.min(end - step, Math.round((start + steps * step) / step) * step)),
      end,
    }
  }

  return {
    start,
    end: Math.max(start + step, Math.min(24 * 60, Math.round((end + steps * step) / step) * step)),
  }
}

/** Convert the calendar resize shortcuts into a snapped time range. */
export function getCalendarKeyboardResizeRange(
  startMinutes: number,
  endMinutes: number,
  key: string,
  shiftKey: boolean,
  altKey: boolean,
  stepMinutes = 15,
  ctrlKey = false,
  metaKey = false,
): { start: number; end: number } | null {
  if (!shiftKey || ctrlKey || metaKey || (key !== "ArrowUp" && key !== "ArrowDown")) return null
  const edge = altKey ? "start" : "end"
  const deltaSteps = key === "ArrowUp" ? -1 : 1
  return getCalendarResizeRange(startMinutes, endMinutes, edge, deltaSteps, stepMinutes)
}

/** Update both ends of a time block after resizing it on the calendar. */
export function getCalendarResizePatch(
  _task: Task,
  day: string,
  startMinutes: number,
  endMinutes: number,
): Partial<Task> {
  const start = Math.max(0, Math.min(23 * 60 + 45, Math.round(startMinutes / 15) * 15))
  const end = Math.max(start + 15, Math.min(24 * 60, Math.round(endMinutes / 15) * 15))
  return {
    scheduledDate: day,
    startAt: localDateTime(day, start),
    endAt: localDateTime(day, end),
    allDay: false,
  }
}


/** Resolve a mouse-drag selection to an inclusive set of half-hour slots. */
export function getCalendarSelectionRange(
  anchorMinutes: number,
  deltaSteps: number,
  slotStep = 30,
  minMinutes = 0,
  maxMinutes = 24 * 60,
): { start: number; end: number } {
  const step = Math.max(1, Math.round(slotStep))
  const min = Math.max(0, Math.min(24 * 60 - step, Math.ceil(minMinutes / step) * step))
  const max = Math.max(min + step, Math.min(24 * 60, Math.floor(maxMinutes / step) * step))
  const anchor = Math.max(min, Math.min(max - step, Math.round(anchorMinutes / step) * step))
  const active = Math.max(min, Math.min(max - step, anchor + Math.round(deltaSteps) * step))
  return { start: Math.min(anchor, active), end: Math.max(anchor, active) + step }
}

export interface CalendarSessionRange {
  start: number
  end: number
}

interface TimestampRange {
  start: number
  end: number
}

/** Split an absolute time interval whenever the local UTC offset changes. */
function splitAtTimezoneTransitions(start: number, end: number): TimestampRange[] {
  const segments: TimestampRange[] = []
  let segmentStart = start
  const probeStep = 60 * 60 * 1000

  while (segmentStart < end) {
    const offset = new Date(segmentStart).getTimezoneOffset()
    let probe = Math.min(end, segmentStart + probeStep)

    while (probe < end && new Date(probe).getTimezoneOffset() === offset) {
      probe = Math.min(end, probe + probeStep)
    }

    if (new Date(probe).getTimezoneOffset() === offset) {
      segments.push({ start: segmentStart, end })
      break
    }

    // Find the first millisecond that belongs to the new offset. This keeps
    // both sides of repeated and skipped local hours separate on the grid.
    let lower = segmentStart
    let upper = probe
    while (upper - lower > 1) {
      const middle = lower + Math.floor((upper - lower) / 2)
      if (new Date(middle).getTimezoneOffset() === offset) lower = middle
      else upper = middle
    }

    segments.push({ start: segmentStart, end: upper })
    segmentStart = upper
  }

  return segments
}

function localMinuteOfDay(timestamp: number, rounding: "floor" | "ceil"): number {
  const date = new Date(timestamp)
  const milliseconds =
    date.getHours() * 60 * 60_000 +
    date.getMinutes() * 60_000 +
    date.getSeconds() * 1000 +
    date.getMilliseconds()
  return rounding === "floor"
    ? Math.floor(milliseconds / 60_000)
    : Math.ceil(milliseconds / 60_000)
}

/**
 * Clip a completed session to a local day and project each constant-offset
 * segment onto the calendar's wall-clock axis. A DST transition can therefore
 * produce two visual ranges instead of shifting or reversing the session.
 */
export function getCalendarSessionRanges(
  session: Pick<TimeSession, "startedAt" | "endedAt">,
  day: string,
): CalendarSessionRange[] {
  const start = new Date(session.startedAt)
  const end = new Date(session.endedAt)
  const dayStart = new Date(`${day}T00:00:00`)
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end <= start ||
    !Number.isFinite(dayStart.getTime())
  ) return []

  const dayEnd = new Date(dayStart)
  dayEnd.setDate(dayEnd.getDate() + 1)
  const dayStartMs = dayStart.getTime()
  const dayEndMs = dayEnd.getTime()
  const clippedStart = Math.max(start.getTime(), dayStartMs)
  const clippedEnd = Math.min(end.getTime(), dayEndMs)
  if (clippedEnd <= clippedStart) return []

  return splitAtTimezoneTransitions(clippedStart, clippedEnd).flatMap((segment) => {
    const rangeStart = segment.start === dayStartMs
      ? 0
      : localMinuteOfDay(segment.start, "floor")
    const rangeEnd = segment.end === dayEndMs
      ? 24 * 60
      : localMinuteOfDay(segment.end - 1, "ceil")
    return rangeEnd > rangeStart ? [{ start: rangeStart, end: rangeEnd }] : []
  })
}

/** Return the wall-clock bounds when a caller only needs to know whether a session touches the day. */
export function getCalendarSessionRange(
  session: Pick<TimeSession, "startedAt" | "endedAt">,
  day: string,
): CalendarSessionRange | null {
  const ranges = getCalendarSessionRanges(session, day)
  if (ranges.length === 0) return null
  return {
    start: Math.min(...ranges.map((range) => range.start)),
    end: Math.max(...ranges.map((range) => range.end)),
  }
}



/** Calculate a readable pixels-per-hour value that fits the visible time range into a planner viewport. */
export function getCalendarFitPixelsPerHour(
  containerHeight: number,
  fixedHeight: number,
  startHour: number,
  endHour: number,
): number | null {
  if (
    !Number.isFinite(containerHeight) ||
    !Number.isFinite(fixedHeight) ||
    !Number.isFinite(startHour) ||
    !Number.isFinite(endHour) ||
    endHour <= startHour
  ) return null
  const hours = endHour - startHour
  const availableHeight = containerHeight - fixedHeight
  const pixelsPerHour = Math.floor(availableHeight / hours)
  if (!Number.isFinite(pixelsPerHour) || pixelsPerHour < 20) return null
  return pixelsPerHour
}

/** Convert pointer displacement plus scroll displacement into snapped resize steps. */
export function getCalendarResizeDeltaSteps(
  pointerY: number,
  startY: number,
  scrollTop: number,
  startScrollTop: number,
  slotHeight: number,
): number {
  if (
    !Number.isFinite(pointerY) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(scrollTop) ||
    !Number.isFinite(startScrollTop) ||
    !Number.isFinite(slotHeight) ||
    slotHeight <= 0
  ) return 0

  return Math.round(((pointerY - startY) + (scrollTop - startScrollTop)) / slotHeight)
}

/** Return a signed scroll step when a pointer enters the top or bottom edge zone. */
export function getCalendarAutoScrollDelta(
  pointerY: number,
  containerTop: number,
  containerBottom: number,
  edgeSize = 64,
  maxStep = 18,
): number {
  if (
    !Number.isFinite(pointerY) ||
    !Number.isFinite(containerTop) ||
    !Number.isFinite(containerBottom) ||
    containerBottom <= containerTop
  ) return 0

  const height = containerBottom - containerTop
  const edge = Math.min(
    height / 2,
    Number.isFinite(edgeSize) ? Math.max(1, Math.round(edgeSize)) : 64,
  )
  const maximum = Number.isFinite(maxStep)
    ? Math.max(1, Math.min(64, Math.round(maxStep)))
    : 18
  const distanceFromTop = pointerY - containerTop
  if (distanceFromTop < edge) {
    const intensity = Math.max(0, Math.min(1, (edge - Math.max(0, distanceFromTop)) / edge))
    return intensity > 0 ? -Math.max(1, Math.ceil(maximum * intensity * intensity)) : 0
  }

  const distanceFromBottom = containerBottom - pointerY
  if (distanceFromBottom < edge) {
    const intensity = Math.max(0, Math.min(1, (edge - Math.max(0, distanceFromBottom)) / edge))
    return intensity > 0 ? Math.max(1, Math.ceil(maximum * intensity * intensity)) : 0
  }

  return 0
}

/** Convert a pointer position inside a day column to the nearest visible time slot. */
export function getCalendarDropMinutes(
  clientY: number,
  top: number,
  height: number,
  startMinutes: number,
  endMinutes: number,
  slotStep = 30,
): number | null {
  if (
    !Number.isFinite(clientY) ||
    !Number.isFinite(top) ||
    !Number.isFinite(height) ||
    height <= 0 ||
    !Number.isFinite(startMinutes) ||
    !Number.isFinite(endMinutes) ||
    endMinutes <= startMinutes
  ) return null
  const step = Math.max(1, Math.round(slotStep))
  const ratio = Math.max(0, Math.min(1 - Number.EPSILON, (clientY - top) / height))
  const rawMinutes = startMinutes + ratio * (endMinutes - startMinutes)
  const lowerBound = Math.ceil(startMinutes / step) * step
  const upperBound = Math.max(lowerBound, Math.floor((endMinutes - step) / step) * step)
  return Math.max(lowerBound, Math.min(upperBound, Math.floor(rawMinutes / step) * step))
}


export interface CalendarDayActivity {
  scheduled: number
  deadlines: number
  completed: number
  timeBlocks: number
  sessions: number
}

/** Summarize task and time-session activity for the dates in a compact month calendar. */
export function getCalendarDayActivity(
  tasks: readonly Task[],
  sessions: readonly TimeSession[],
  days: readonly string[],
  isDoneStatus: (status: Task["status"]) => boolean,
): Map<string, CalendarDayActivity> {
  const result = new Map<string, CalendarDayActivity>(
    days.map((day) => [day, { scheduled: 0, deadlines: 0, completed: 0, timeBlocks: 0, sessions: 0 }]),
  )
  const seenTaskIds = new Set<string>()

  for (const task of tasks) {
    if (seenTaskIds.has(task.id) || task.archived || task.deletedAt) continue
    seenTaskIds.add(task.id)

    const scheduledDay = task.scheduledDate ?? dateTimeLocalDateKey(task.startAt)
    if (scheduledDay && result.has(scheduledDay)) result.get(scheduledDay)!.scheduled += 1
    if (task.dueDate && result.has(task.dueDate)) result.get(task.dueDate)!.deadlines += 1
    if (task.startAt && !task.allDay) {
      const timeBlockDay = dateTimeLocalDateKey(task.startAt)
      if (timeBlockDay && result.has(timeBlockDay)) result.get(timeBlockDay)!.timeBlocks += 1
    }

    const completedDay = dateTimeLocalDateKey(task.completedAt)
      ?? (isDoneStatus(task.status) ? dateTimeLocalDateKey(task.updatedAt) : undefined)
    if (completedDay && result.has(completedDay)) result.get(completedDay)!.completed += 1
  }

  for (const session of sessions) {
    for (const day of days) {
      if (getCalendarSessionRanges(session, day).length > 0) result.get(day)!.sessions += 1
    }
  }

  return result
}


/** Resolve keyboard movement within a calendar week to a day offset. */
export function getCalendarKeyboardDayOffset(
  key: string,
  day: string,
  weekStartsOn = 1,
): number | null {
  const date = new Date(`${day}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return null

  const [year, month, dateOfMonth] = day.split("-").map(Number)
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) ||
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== dateOfMonth
  ) return null

  if (key === "ArrowLeft") return -1
  if (key === "ArrowRight") return 1
  if (key === "ArrowUp") return -7
  if (key === "ArrowDown") return 7

  const firstDay = Number.isFinite(weekStartsOn)
    ? ((Math.trunc(weekStartsOn) % 7) + 7) % 7
    : 1
  const weekdayOffset = (date.getDay() - firstDay + 7) % 7
  if (key === "Home") return weekdayOffset === 0 ? 0 : -weekdayOffset
  if (key === "End") return 6 - weekdayOffset
  return null
}

/** Move the focused calendar date by one month (or one year with Shift), clamping month-end dates. */
export function getCalendarKeyboardMonthTarget(
  key: string,
  day: string,
  shiftKey = false,
): string | null {
  if (key !== "PageUp" && key !== "PageDown") return null

  const date = new Date(`${day}T12:00:00`)
  const [year, month, dayOfMonth] = day.split("-").map(Number)
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) ||
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== dayOfMonth
  ) return null

  const monthDelta = (key === "PageUp" ? -1 : 1) * (shiftKey ? 12 : 1)
  const originalDay = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + monthDelta)
  const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate()
  date.setDate(Math.min(originalDay, lastDayOfMonth))
  return isoDate(date)
}

/** Return the next agenda chunk size without exceeding the view's bounded day window. */
export function getAgendaLoadIncrement(
  currentCount: number,
  chunkSize = 7,
  maxDays = 365,
): number {
  const current = Number.isFinite(currentCount) ? Math.max(0, Math.floor(currentCount)) : 0
  const chunk = Number.isFinite(chunkSize) ? Math.max(1, Math.floor(chunkSize)) : 7
  const maximum = Number.isFinite(maxDays) ? Math.max(0, Math.floor(maxDays)) : 365
  return Math.max(0, Math.min(chunk, maximum - current))
}
