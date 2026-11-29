/**
 * Minimal iCalendar (ICS) export for tasks with dates/time blocks.
 * RFC 5545 subset — VEVENT only, no full recurrence expansion.
 */
import type { Task } from "./types"

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

/** Format Date as UTC TIMESTAMP: YYYYMMDDTHHMMSSZ */
export function toIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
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

function foldLine(line: string): string {
  if (line.length <= 75) return line
  const parts: string[] = []
  let rest = line
  parts.push(rest.slice(0, 75))
  rest = rest.slice(75)
  while (rest.length > 0) {
    parts.push(" " + rest.slice(0, 74))
    rest = rest.slice(74)
  }
  return parts.join("\r\n")
}

export type IcsExportOptions = {
  prodId?: string
  calendarName?: string
  now?: () => Date
}

function taskEventDay(task: Task): string | undefined {
  if (task.startAt) return task.startAt.slice(0, 10)
  return task.scheduledDate || task.dueDate
}

export function taskToVEvent(task: Task, now: Date = new Date()): string | null {
  if (task.deletedAt || task.archived) return null
  const day = taskEventDay(task)
  if (!day) return null

  const uid = `${task.id}@nexora.local`
  const stamp = toIcsUtc(now)
  const summary = escapeIcsText(task.title)
  const description = task.description ? escapeIcsText(task.description) : undefined
  const lines: string[] = ["BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${stamp}`]

  if (task.startAt && !task.allDay) {
    const start = new Date(task.startAt)
    if (Number.isNaN(start.getTime())) return null
    lines.push(`DTSTART:${toIcsUtc(start)}`)
    if (task.endAt) {
      const end = new Date(task.endAt)
      if (!Number.isNaN(end.getTime())) lines.push(`DTEND:${toIcsUtc(end)}`)
    } else {
      const end = new Date(start.getTime() + 60 * 60 * 1000)
      lines.push(`DTEND:${toIcsUtc(end)}`)
    }
  } else {
    const startDate = toIcsDate(day)
    lines.push(`DTSTART;VALUE=DATE:${startDate}`)
    const [y, m, d] = day.split("-").map(Number)
    const next = new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + 1))
    lines.push(
      `DTEND;VALUE=DATE:${next.getUTCFullYear()}${pad2(next.getUTCMonth() + 1)}${pad2(next.getUTCDate())}`,
    )
  }

  lines.push(`SUMMARY:${summary}`)
  if (description) lines.push(`DESCRIPTION:${description}`)
  if (task.status === "done" || task.status === "cancelled") {
    lines.push("STATUS:CANCELLED")
  } else {
    lines.push("STATUS:CONFIRMED")
  }
  lines.push("END:VEVENT")
  return lines.map(foldLine).join("\r\n")
}

export function serializeTasksIcs(tasks: Task[], options: IcsExportOptions = {}): string {
  const now = options.now?.() ?? new Date()
  const prodId = options.prodId ?? "-//Nexora//Task Calendar//RU"
  const name = options.calendarName ?? "Nexora"
  const events = tasks
    .map((t) => taskToVEvent(t, now))
    .filter((e): e is string => Boolean(e))

  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${prodId}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(name)}`,
    ...events,
    "END:VCALENDAR",
  ]
  return body.map(foldLine).join("\r\n") + "\r\n"
}
