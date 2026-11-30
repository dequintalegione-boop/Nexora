import test from "node:test"
import assert from "node:assert/strict"
import { normalizeCalendarDayCount, normalizeCalendarTimeRange, normalizeCalendarView, normalizeCalendarVisibilityPreferences, normalizeCalendarFilterPreferences } from "./calendar-preferences.ts"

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


test("restores the selected calendar time range and accepts the full-day boundaries", () => {
  assert.deepEqual(normalizeCalendarTimeRange(8, 19), { startHour: 8, endHour: 19 })
  assert.deepEqual(normalizeCalendarTimeRange(0, 24), { startHour: 0, endHour: 24 })
  assert.deepEqual(normalizeCalendarTimeRange(8, undefined), { startHour: 8, endHour: 22 })
})

test("uses a safe default calendar time range for missing or invalid values", () => {
  assert.deepEqual(normalizeCalendarTimeRange(undefined, undefined), { startHour: 6, endHour: 22 })
  assert.deepEqual(normalizeCalendarTimeRange(-1, 20), { startHour: 6, endHour: 20 })
  assert.deepEqual(normalizeCalendarTimeRange(8, 25), { startHour: 8, endHour: 22 })
  assert.deepEqual(normalizeCalendarTimeRange(18, 8), { startHour: 6, endHour: 22 })
  assert.deepEqual(normalizeCalendarTimeRange(7.5, 20), { startHour: 6, endHour: 20 })
})

test("restores persisted calendar filter selections and defaults invalid values to no filter", () => {
  assert.deepEqual(normalizeCalendarFilterPreferences(undefined), {
    projectId: "",
    directionId: "",
    statusId: "",
    tag: "",
    priorityId: "",
  })
  assert.deepEqual(normalizeCalendarFilterPreferences({
    calendarFilterProjectId: "project-1",
    calendarFilterDirectionId: "direction-1",
    calendarFilterStatusId: "in-progress",
    calendarFilterTag: "planning",
    calendarFilterPriorityId: "high",
  }), {
    projectId: "project-1",
    directionId: "direction-1",
    statusId: "in-progress",
    tag: "planning",
    priorityId: "high",
  })
  assert.deepEqual(normalizeCalendarFilterPreferences({
    calendarFilterProjectId: 42,
    calendarFilterDirectionId: null,
    calendarFilterStatusId: {},
    calendarFilterTag: false,
    calendarFilterPriorityId: "high",
  }), {
    projectId: "",
    directionId: "",
    statusId: "",
    tag: "",
    priorityId: "high",
  })
})

test("restores persisted visibility filters and defaults older profiles to all visible", () => {
  assert.deepEqual(normalizeCalendarVisibilityPreferences(undefined), {
    showDue: true,
    showScheduled: true,
    showWeekends: true,
    showTimeEntries: true,
  })
  assert.deepEqual(normalizeCalendarVisibilityPreferences({
    calendarShowDue: false,
    calendarShowScheduled: true,
    calendarShowWeekends: false,
    calendarShowTimeEntries: false,
  }), {
    showDue: false,
    showScheduled: true,
    showWeekends: false,
    showTimeEntries: false,
  })
})

test("normalizes invalid visibility filter values to safe enabled defaults", () => {
  assert.deepEqual(normalizeCalendarVisibilityPreferences({
    calendarShowDue: "false",
    calendarShowScheduled: 0,
    calendarShowWeekends: null,
    calendarShowTimeEntries: false,
  }), {
    showDue: true,
    showScheduled: true,
    showWeekends: true,
    showTimeEntries: false,
  })
})
