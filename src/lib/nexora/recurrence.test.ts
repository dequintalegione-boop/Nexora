import test from "node:test"
import assert from "node:assert/strict"
import {
  formatICalendarRecurrence,
  getNextRecurrenceOccurrence,
  getRecurrenceOccurrences,
  parseICalendarRecurrence,
} from "./recurrence.ts"

test("monthly BYSETPOS selects the last weekday of each month", () => {
  const rule = {
    frequency: "monthly" as const,
    interval: 1,
    byDay: [1, 2, 3, 4, 5].map((weekday) => ({ weekday })),
    bySetPos: [-1],
  }

  assert.deepEqual(
    getRecurrenceOccurrences(rule, "2026-01-01", "2026-01-01", "2026-04-30").map(({ date }) => date),
    ["2026-01-30", "2026-02-27", "2026-03-31", "2026-04-30"],
  )
})

test("weekly BYSETPOS selects the last configured weekday using WKST", () => {
  const rule = {
    frequency: "weekly" as const,
    interval: 1,
    weekStart: 1,
    byDay: [{ weekday: 1 }, { weekday: 3 }, { weekday: 5 }],
    bySetPos: [-1],
  }

  assert.deepEqual(
    getRecurrenceOccurrences(rule, "2026-11-30", "2026-11-30", "2026-12-18").map(({ date }) => date),
    ["2026-12-04", "2026-12-11", "2026-12-18"],
  )
})

test("yearly BYSETPOS selects the first matching weekday across selected months", () => {
  const rule = {
    frequency: "yearly" as const,
    interval: 1,
    byMonth: [1, 2],
    byDay: [{ weekday: 1 }],
    bySetPos: [1],
  }

  assert.deepEqual(
    getRecurrenceOccurrences(rule, "2026-01-05", "2026-01-01", "2028-12-31").map(({ date }) => date),
    ["2026-01-05", "2027-01-04", "2028-01-03"],
  )
})

test("BYSETPOS participates in COUNT, UNTIL and next-occurrence calculations", () => {
  const rule = {
    frequency: "monthly" as const,
    interval: 1,
    byDay: [1, 2, 3, 4, 5].map((weekday) => ({ weekday })),
    bySetPos: [-1],
    count: 3,
  }

  assert.deepEqual(
    getRecurrenceOccurrences(rule, "2026-01-01", "2026-01-01", "2026-12-31").map(({ date, number }) => [date, number]),
    [
      ["2026-01-30", 1],
      ["2026-02-27", 2],
      ["2026-03-31", 3],
    ],
  )
  assert.deepEqual(getNextRecurrenceOccurrence(rule, "2026-01-01", "2026-01-30"), {
    date: "2026-02-27",
    number: 2,
  })

  const untilRule = { ...rule, count: undefined, until: "2026-02-28" }
  assert.deepEqual(
    getRecurrenceOccurrences(untilRule, "2026-01-01", "2026-01-01", "2026-12-31").map(({ date }) => date),
    ["2026-01-30", "2026-02-27"],
  )
})

test("iCalendar RRULE parser and serializer preserve positive and negative BYSETPOS values", () => {
  const parsed = parseICalendarRecurrence(
    "DTSTART;VALUE=DATE:20260130\r\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1,1",
  )

  assert.equal(parsed.startDate, "2026-01-30")
  assert.deepEqual(parsed.rule.bySetPos, [-1, 1])

  const serialized = formatICalendarRecurrence(parsed.rule, parsed.startDate!)
  const roundTrip = parseICalendarRecurrence(serialized)
  assert.deepEqual(roundTrip.rule.bySetPos, [-1, 1])
  assert.deepEqual(roundTrip.rule.byDay, parsed.rule.byDay)
})

test("BYSETPOS rejects zero, out-of-range values and rules without another BY selector", () => {
  assert.throws(
    () => parseICalendarRecurrence("RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=0"),
    /Некорректное значение BYSETPOS/,
  )
  assert.throws(
    () => parseICalendarRecurrence("RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=367"),
    /Некорректное значение BYSETPOS/,
  )
  assert.throws(
    () => parseICalendarRecurrence("RRULE:FREQ=MONTHLY;BYSETPOS=-1"),
    /вместе с другим селектором BY/,
  )
  assert.throws(
    () => formatICalendarRecurrence(
      { frequency: "monthly", interval: 1, bySetPos: [0] },
      "2026-01-01",
    ),
    /BYSETPOS должен содержать целые позиции/,
  )
})
