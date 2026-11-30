/**
 * iCalendar (ICS) export for dated tasks and recurring task series.
 * Recurrence is exported as an RFC 5545 RRULE master with EXDATEs and
 * RECURRENCE-ID overrides for materialized occurrences.
 */
import { dateTimeLocalDateKey, shiftDateTimeByCalendarDays } from "./dates.ts"
import { buildIcsVTimezone, formatIcsDateTimeInZone, normalizeIanaTimeZone } from "./ics-timezone.ts"
import { formatICalendarRecurrence } from "./recurrence.ts"
import type { RecurrenceRule, Task } from "./types"

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

/** Format Date as UTC TIMESTAMP: YYYYMMDDTHHMMSSZ */
export function toIcsUtc(date: Date): string {
  return (
    String(date.getUTCFullYear()).padStart(4, "0") +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    "T" +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    "Z"
  )
}

/** Format date-only as VALUE=DATE: YYYYMMDD */
export function toIcsDate(isoDate: string): string {
  const d = isoDate.slice(0, 10).replace(/-/g, "")
  return d.length === 8 ? d : isoDate.replace(/-/g, "").slice(0, 8)
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n/g, "\\n")
    .replace(/\n/g, "\\n")
}

/** Fold content lines at the RFC 5545 75-octet limit (text here is UTF-8). */
const utf8Encoder = new TextEncoder()

function foldLine(line: string): string {
  const parts: string[] = []
  let current = ""
  let bytes = 0

  for (const character of line) {
    const characterBytes = utf8Encoder.encode(character).length
    if (bytes + characterBytes > 75 && current) {
      parts.push(current)
      current = " " + character
      bytes = 1 + characterBytes
    } else {
      current += character
      bytes += characterBytes
    }
  }

  if (current || parts.length === 0) parts.push(current)
  return parts.join("\r\n")
}

export type IcsExportOptions = {
  prodId?: string
  calendarName?: string
  now?: () => Date
}

type VEventOptions = {
  uid?: string
  recurrenceId?: string
  timeZone?: string
}

function taskEventDay(task: Task): string | undefined {
  if (task.allDay) {
    return task.scheduledDate || task.dueDate || dateTimeLocalDateKey(task.startAt, task.timezone)
  }
  if (task.startAt) return dateTimeLocalDateKey(task.startAt, task.timezone)
  return task.scheduledDate || task.dueDate
}

function taskRecurrenceRule(task: Task): RecurrenceRule | undefined {
  return task.recurrenceRule ?? (task.repeat ? { frequency: task.repeat, interval: 1 } : undefined)
}

function recurrenceAnchorTask(task: Task): Task {
  return {
    ...task,
    scheduledDate: task.recurrenceStartScheduledDate ?? task.scheduledDate,
    dueDate: task.recurrenceStartDueDate ?? task.dueDate,
    startAt: task.recurrenceStartStartAt ?? task.startAt,
    endAt: task.recurrenceStartEndAt ?? task.endAt,
  }
}

function dateOrdinal(day: string): number {
  const [year, month, date] = day.split("-").map(Number)
  return Math.floor(Date.UTC(year, month - 1, date) / 86_400_000)
}

function occurrenceInstant(day: string, anchorStartAt: string, timeZone?: string): Date {
  const normalizedTimeZone = normalizeIanaTimeZone(timeZone)
  if (normalizedTimeZone) {
    const anchorDay = dateTimeLocalDateKey(anchorStartAt, normalizedTimeZone)
    if (!anchorDay) throw new Error("Не удалось определить дату начала повторяющейся задачи.")
    const offsetDays = dateOrdinal(day) - dateOrdinal(anchorDay)
    const shifted = shiftDateTimeByCalendarDays(anchorStartAt, offsetDays, normalizedTimeZone)
    const date = shifted ? new Date(shifted) : new Date(Number.NaN)
    if (Number.isNaN(date.getTime())) {
      throw new Error("Не удалось преобразовать дату экземпляра повторяющейся задачи: " + day)
    }
    return date
  }

  const timePart = anchorStartAt.slice(10)
  const date = new Date(day + (timePart || "T00:00:00"))
  if (Number.isNaN(date.getTime())) {
    throw new Error("Не удалось преобразовать дату экземпляра повторяющейся задачи: " + day)
  }
  return date
}

function occurrenceUtcDateTime(day: string, anchorStartAt: string, timeZone?: string): string {
  return toIcsUtc(occurrenceInstant(day, anchorStartAt, timeZone))
}

function recurrenceLines(
  task: Task,
  rule: RecurrenceRule,
  startDate: string,
  anchorStartAt?: string,
): string[] {
  const timed = Boolean(anchorStartAt && !task.allDay)
  const timeZone = timed ? normalizeIanaTimeZone(task.timezone) : undefined
  const excludedDates = [...new Set([
    ...(rule.excludeDates ?? []),
    ...(task.skippedOccurrences ?? []),
  ])].sort()
  const normalizedRule: RecurrenceRule = {
    ...rule,
    excludeDates: excludedDates.length ? excludedDates : undefined,
  }

  return formatICalendarRecurrence(normalizedRule, startDate)
    .split(/\r?\n/)
    .filter((line) => line.startsWith("RRULE:") || line.startsWith("EXDATE"))
    .map((line) => {
      if (!timed || !anchorStartAt) return line

      if (line.startsWith("RRULE:")) {
        return line.replace(/UNTIL=(\d{8})/, (_match, compactDate: string) => {
          const day = compactDate.slice(0, 4) + "-" + compactDate.slice(4, 6) + "-" + compactDate.slice(6, 8)
          return "UNTIL=" + occurrenceUtcDateTime(day, anchorStartAt, timeZone)
        })
      }

      if (line.startsWith("EXDATE;VALUE=DATE:")) {
        const dates = line.slice("EXDATE;VALUE=DATE:".length).split(",")
        const values = dates.map((compactDate) => {
          const day = compactDate.slice(0, 4) + "-" + compactDate.slice(4, 6) + "-" + compactDate.slice(6, 8)
          const instant = occurrenceInstant(day, anchorStartAt, timeZone)
          return timeZone
            ? formatIcsDateTimeInZone(instant, timeZone)
            : toIcsUtc(instant)
        })
        return (timeZone ? "EXDATE;TZID=" + timeZone + ":" : "EXDATE:") + values.join(",")
      }
      return line
    })
}

function createVEvent(
  task: Task,
  now: Date,
  options: VEventOptions = {},
): string | null {
  if (task.deletedAt || task.archived) return null
  const day = taskEventDay(task)
  if (!day) return null

  const uid = options.uid ?? (task.id + "@nexora.local")
  const lines: string[] = ["BEGIN:VEVENT", "UID:" + uid, "DTSTAMP:" + toIcsUtc(now)]
  if (options.recurrenceId) lines.push(options.recurrenceId)

  if (task.startAt && !task.allDay) {
    const start = new Date(task.startAt)
    if (Number.isNaN(start.getTime())) return null
    const timeZone = normalizeIanaTimeZone(options.timeZone ?? task.timezone)
    lines.push(
      timeZone
        ? "DTSTART;TZID=" + timeZone + ":" + formatIcsDateTimeInZone(start, timeZone)
        : "DTSTART:" + toIcsUtc(start),
    )
    if (task.endAt) {
      const end = new Date(task.endAt)
      if (!Number.isNaN(end.getTime())) {
        lines.push(
          timeZone
            ? "DTEND;TZID=" + timeZone + ":" + formatIcsDateTimeInZone(end, timeZone)
            : "DTEND:" + toIcsUtc(end),
        )
      }
    } else {
      const end = new Date(start.getTime() + 60 * 60 * 1000)
      lines.push(
        timeZone
          ? "DTEND;TZID=" + timeZone + ":" + formatIcsDateTimeInZone(end, timeZone)
          : "DTEND:" + toIcsUtc(end),
      )
    }
  } else {
    const startDate = toIcsDate(day)
    lines.push("DTSTART;VALUE=DATE:" + startDate)
    const [y, m, d] = day.split("-").map(Number)
    const next = new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + 1))
    lines.push(
      "DTEND;VALUE=DATE:" +
      String(next.getUTCFullYear()).padStart(4, "0") +
      pad2(next.getUTCMonth() + 1) +
      pad2(next.getUTCDate()),
    )
  }

  lines.push("SUMMARY:" + escapeIcsText(task.title))
  if (task.description) lines.push("DESCRIPTION:" + escapeIcsText(task.description))
  lines.push(task.status === "cancelled" ? "STATUS:CANCELLED" : "STATUS:CONFIRMED")
  lines.push("END:VEVENT")
  return lines.map(foldLine).join("\r\n")
}

function addPropertiesBeforeSummary(event: string, properties: string[]): string {
  if (!properties.length) return event
  const marker = "\r\nSUMMARY:"
  const index = event.indexOf(marker)
  if (index < 0) return event
  return event.slice(0, index) + "\r\n" + properties.map(foldLine).join("\r\n") + event.slice(index)
}

function recurrenceIdProperty(root: Task, occurrenceDate: string): string {
  const anchor = recurrenceAnchorTask(root)
  if (anchor.startAt && !anchor.allDay) {
    const timeZone = normalizeIanaTimeZone(root.timezone)
    const instant = occurrenceInstant(occurrenceDate, anchor.startAt, timeZone)
    return timeZone
      ? "RECURRENCE-ID;TZID=" + timeZone + ":" + formatIcsDateTimeInZone(instant, timeZone)
      : "RECURRENCE-ID:" + toIcsUtc(instant)
  }
  return "RECURRENCE-ID;VALUE=DATE:" + toIcsDate(occurrenceDate)
}

export function taskToVEvent(task: Task, now: Date = new Date()): string | null {
  return createVEvent(task, now)
}

export function serializeTasksIcs(tasks: Task[], options: IcsExportOptions = {}): string {
  const now = options.now?.() ?? new Date()
  const prodId = options.prodId ?? "-//Nexora//Task Calendar//RU"
  const name = options.calendarName ?? "Nexora"
  const events: string[] = []
  const roots = tasks.filter((task) =>
    taskRecurrenceRule(task) && (task.recurrenceParentId ?? task.id) === task.id,
  )
  const rootIds = new Set(roots.map((task) => task.id))
  const handledIds = new Set<string>()

  for (const root of roots) {
    handledIds.add(root.id)
    const children = tasks.filter((task) =>
      task.recurrenceParentId === root.id && task.id !== root.id,
    )
    for (const child of children) handledIds.add(child.id)

    if (root.deletedAt || root.archived) continue
    const anchorTask = recurrenceAnchorTask(root)
    const startDate =
      root.recurrenceStartDate ??
      root.occurrenceDate ??
      taskEventDay(anchorTask)
    if (!startDate) continue

    const master = createVEvent(anchorTask, now, { uid: root.id + "@nexora.local" })
    if (!master) continue
    const rule = taskRecurrenceRule(root)!
    const properties = recurrenceLines(root, rule, startDate, anchorTask.startAt)
    events.push(addPropertiesBeforeSummary(master, properties))

    for (const child of children) {
      if (!child.occurrenceDate) continue
      const override = createVEvent(child, now, {
        uid: root.id + "@nexora.local",
        recurrenceId: recurrenceIdProperty(root, child.occurrenceDate),
        timeZone: root.timezone,
      })
      if (override) events.push(override)
    }
  }

  for (const task of tasks) {
    if (handledIds.has(task.id)) continue
    if (task.recurrenceParentId && rootIds.has(task.recurrenceParentId)) continue
    const event = createVEvent(task, now)
    if (event) events.push(event)
  }

  const timeZones = new Set<string>()
  for (const task of tasks) {
    if (task.deletedAt || task.archived || task.allDay) continue
    const timeZone = normalizeIanaTimeZone(task.timezone)
    if (!timeZone) continue
    if (task.startAt || task.recurrenceStartStartAt) timeZones.add(timeZone)
  }
  const timeZoneComponents = [...timeZones]
    .sort()
    .map((timeZone) => buildIcsVTimezone(timeZone))
    .filter((component): component is string => Boolean(component))

  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:" + prodId,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + escapeIcsText(name),
    ...timeZoneComponents,
    ...events,
    "END:VCALENDAR",
  ]
  return body.flatMap((block) => block.split(/\r?\n/)).map(foldLine).join("\r\n") + "\r\n"
}
