import test from "node:test"
import assert from "node:assert/strict"
import { serializeTasksIcs, taskToVEvent, toIcsDate, toIcsUtc } from "./ics-export.ts"
import type { Task } from "./types.ts"

const base = {
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "todo" as const,
  priority: "none" as const,
}

test("toIcsDate strips dashes", () => {
  assert.equal(toIcsDate("2026-11-29"), "20261129")
})

test("toIcsUtc format", () => {
  const s = toIcsUtc(new Date("2026-11-29T12:30:00.000Z"))
  assert.equal(s, "20261129T123000Z")
})

test("all-day task becomes DATE VEVENT", () => {
  const task: Task = {
    ...base,
    id: "t1",
    title: "Meet; team",
    scheduledDate: "2026-11-29",
    allDay: true,
  }
  const vevent = taskToVEvent(task, new Date("2026-11-29T10:00:00.000Z"))
  assert.ok(vevent)
  assert.match(vevent!, /DTSTART;VALUE=DATE:20261129/)
  assert.match(vevent!, /SUMMARY:Meet\\; team/)
})

test("timed task uses UTC timestamps", () => {
  const task: Task = {
    ...base,
    id: "t2",
    title: "Focus",
    startAt: "2026-11-29T09:00:00.000Z",
    endAt: "2026-11-29T10:00:00.000Z",
  }
  const vevent = taskToVEvent(task, new Date("2026-11-29T08:00:00.000Z"))
  assert.ok(vevent)
  assert.match(vevent!, /DTSTART:20261129T090000Z/)
  assert.match(vevent!, /DTEND:20261129T100000Z/)
})

test("tasks without dates are skipped", () => {
  const task: Task = { ...base, id: "t3", title: "Inbox" }
  assert.equal(taskToVEvent(task), null)
})

test("completed tasks remain confirmed calendar events; only cancellation cancels them", () => {
  const done: Task = { ...base, id: "done", title: "Done", dueDate: "2026-11-29", status: "done" }
  const cancelled: Task = { ...base, id: "cancelled", title: "Cancelled", dueDate: "2026-11-29", status: "cancelled" }
  assert.match(taskToVEvent(done)!, /STATUS:CONFIRMED/)
  assert.match(taskToVEvent(cancelled)!, /STATUS:CANCELLED/)
})

test("all-day recurrence exports RRULE and combines configured exclusions with skipped dates", () => {
  const root: Task = {
    ...base,
    id: "series",
    title: "Read",
    scheduledDate: "2026-11-30",
    allDay: true,
    recurrenceRule: {
      frequency: "weekly",
      interval: 1,
      byDay: [{ weekday: 1 }, { weekday: 3 }],
      bySetPos: [1],
      excludeDates: ["2026-12-02"],
    },
    skippedOccurrences: ["2026-12-07"],
  }
  const ics = serializeTasksIcs([root], { now: () => new Date("2026-11-29T00:00:00.000Z") })
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1)
  assert.match(ics, /UID:series@nexora\.local/)
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYSETPOS=1;BYDAY=MO,WE/)
  assert.match(ics, /EXDATE;VALUE=DATE:20261202,20261207/)
})

test("timed events export local DTSTART and DTEND with an IANA VTIMEZONE", () => {
  const task: Task = {
    ...base,
    id: "amsterdam-spring-event",
    title: "Утренний фокус",
    startAt: "2026-03-29T00:30:00.000Z",
    endAt: "2026-03-29T01:30:00.000Z",
    timezone: "Europe/Amsterdam",
  }

  const ics = serializeTasksIcs([task], { now: () => new Date("2026-03-28T00:00:00.000Z") })
  assert.match(ics, /BEGIN:VTIMEZONE/)
  assert.match(ics, /TZID:Europe\/Amsterdam/)
  assert.match(ics, /BEGIN:DAYLIGHT/)
  assert.match(ics, /DTSTART;TZID=Europe\/Amsterdam:20260329T013000/)
  assert.match(ics, /DTEND;TZID=Europe\/Amsterdam:20260329T033000/)
})

test("timed recurrence keeps its local wall-clock time across the spring DST transition", () => {
  const root: Task = {
    ...base,
    id: "amsterdam-daily-series",
    title: "Ежедневная тренировка",
    startAt: "2026-03-28T08:00:00.000Z",
    endAt: "2026-03-28T09:00:00.000Z",
    timezone: "Europe/Amsterdam",
    recurrenceRule: {
      frequency: "daily",
      interval: 1,
      until: "2026-04-02",
      excludeDates: ["2026-03-29"],
    },
  }

  const ics = serializeTasksIcs([root], { now: () => new Date("2026-03-28T00:00:00.000Z") })
  assert.match(ics, /DTSTART;TZID=Europe\/Amsterdam:20260328T090000/)
  assert.match(ics, /DTEND;TZID=Europe\/Amsterdam:20260328T100000/)
  assert.match(ics, /RRULE:FREQ=DAILY;UNTIL=20260402T070000Z/)
  assert.match(ics, /EXDATE;TZID=Europe\/Amsterdam:20260329T090000/)
})

test("timed recurrence overrides use the original occurrence wall-clock time in RECURRENCE-ID", () => {
  const root: Task = {
    ...base,
    id: "amsterdam-override-series",
    title: "Тренировка",
    startAt: "2026-03-28T08:00:00.000Z",
    endAt: "2026-03-28T09:00:00.000Z",
    timezone: "Europe/Amsterdam",
    recurrenceRule: { frequency: "daily", interval: 1 },
  }
  const override: Task = {
    ...base,
    id: "amsterdam-override-series::2026-03-29",
    title: "Тренировка перенесена",
    recurrenceParentId: root.id,
    occurrenceDate: "2026-03-29",
    startAt: "2026-03-30T08:30:00.000Z",
    endAt: "2026-03-30T09:30:00.000Z",
    timezone: "Europe/Amsterdam",
  }

  const ics = serializeTasksIcs([root, override], { now: () => new Date("2026-03-28T00:00:00.000Z") })
  assert.match(ics, /RECURRENCE-ID;TZID=Europe\/Amsterdam:20260329T090000/)
  assert.match(ics, /DTSTART;TZID=Europe\/Amsterdam:20260330T103000/)
})

test("timed recurrence uses matching UTC DATE-TIME values for UNTIL and EXDATE", () => {
  const root: Task = {
    ...base,
    id: "timed-series",
    title: "Workout",
    startAt: "2026-11-29T09:00:00.000Z",
    endAt: "2026-11-29T10:00:00.000Z",
    recurrenceRule: {
      frequency: "daily",
      interval: 1,
      until: "2026-12-02",
      excludeDates: ["2026-11-30"],
    },
  }
  const ics = serializeTasksIcs([root], { now: () => new Date("2026-11-29T00:00:00.000Z") })
  assert.match(ics, /DTSTART:20261129T090000Z/)
  assert.match(ics, /RRULE:FREQ=DAILY;UNTIL=20261202T090000Z/)
  assert.match(ics, /EXDATE:20261130T090000Z/)
})

test("materialized occurrence exports as an override under the series UID", () => {
  const root: Task = {
    ...base,
    id: "series",
    title: "Study",
    scheduledDate: "2026-11-29",
    allDay: true,
    recurrenceRule: { frequency: "daily", interval: 1 },
  }
  const override: Task = {
    ...base,
    id: "series::2026-11-30",
    title: "Study elsewhere",
    status: "planned",
    priority: "high",
    recurrenceParentId: "series",
    occurrenceDate: "2026-11-30",
    scheduledDate: "2026-12-01",
    allDay: true,
  }
  const ics = serializeTasksIcs([root, override], { now: () => new Date("2026-11-29T00:00:00.000Z") })
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 2)
  assert.equal((ics.match(/UID:series@nexora\.local/g) ?? []).length, 2)
  assert.match(ics, /RECURRENCE-ID;VALUE=DATE:20261130/)
  assert.match(ics, /DTSTART;VALUE=DATE:20261201/)
  assert.equal(ics.includes("UID:series::2026-11-30@nexora.local"), false)
})

test("legacy daily repeat exports as an RRULE", () => {
  const root: Task = {
    ...base,
    id: "legacy",
    title: "Daily",
    dueDate: "2026-11-29",
    repeat: "daily",
  }
  const ics = serializeTasksIcs([root])
  assert.match(ics, /RRULE:FREQ=DAILY/)
})

test("serializeTasksIcs wraps calendar and skips undated tasks", () => {
  const ics = serializeTasksIcs(
    [
      { ...base, id: "a", title: "A", dueDate: "2026-12-01" },
      { ...base, id: "b", title: "B" },
    ],
    { now: () => new Date("2026-11-29T00:00:00.000Z") },
  )
  assert.match(ics, /BEGIN:VCALENDAR/)
  assert.match(ics, /END:VCALENDAR/)
  assert.match(ics, /BEGIN:VEVENT/)
  assert.match(ics, /SUMMARY:A/)
  assert.equal(ics.includes("SUMMARY:B"), false)
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1)
})

test("serialized UTF-8 content lines stay within the RFC 5545 75-octet limit", () => {
  const task: Task = {
    ...base,
    id: "folded",
    title: "Задача 🌱 ".repeat(20),
    description: "Описание с кириллицей и emoji 🧭 ".repeat(16),
    scheduledDate: "2026-11-29",
  }
  const ics = serializeTasksIcs([task])
  const physicalLines = ics.split("\r\n").filter(Boolean)
  const encoder = new TextEncoder()
  assert.ok(physicalLines.length > 10)
  assert.ok(physicalLines.every((line) => encoder.encode(line).length <= 75))
})

