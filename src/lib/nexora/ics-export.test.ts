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

test("serializeTasksIcs wraps calendar", () => {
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
})
