import test from "node:test"
import assert from "node:assert/strict"
import { normalizeCalendarDayCount, normalizeCalendarView } from "./calendar-preferences.ts"

test("restores every supported calendar view", () => {
  for (const view of ["year", "month", "week", "days", "day", "list", "agenda"]) {
    assert.equal(normalizeCalendarView(view), view)
  }
})

test("falls back to the weekly calendar for missing or unknown views", () => {
  assert.equal(normalizeCalendarView(undefined), "week")
  assert.equal(normalizeCalendarView(null), "week")
  assert.equal(normalizeCalendarView("timeline"), "week")
  assert.equal(normalizeCalendarView(3), "week")
})

test("keeps the custom day range within the supported two-to-ten-day interval", () => {
  assert.equal(normalizeCalendarDayCount(undefined), 3)
  assert.equal(normalizeCalendarDayCount(Number.NaN), 3)
  assert.equal(normalizeCalendarDayCount(Number.POSITIVE_INFINITY), 3)
  assert.equal(normalizeCalendarDayCount(1), 2)
  assert.equal(normalizeCalendarDayCount(2.6), 3)
  assert.equal(normalizeCalendarDayCount(8), 8)
  assert.equal(normalizeCalendarDayCount(99), 10)
})
