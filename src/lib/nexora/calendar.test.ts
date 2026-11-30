import test from "node:test"
import assert from "node:assert/strict"
import { getAgendaLoadIncrement, getCalendarAutoScrollDelta, getCalendarCreatePatch, getCalendarCreateRange, getCalendarDayActivity, getCalendarDayDropPatch, getCalendarDayTaskCounts, getCalendarDropMinutes, getCalendarFitPixelsPerHour, getCalendarKeyboardDayOffset, getCalendarKeyboardMonthTarget, getCalendarDropPatch, getCalendarKeyboardResizeRange, getCalendarResizePatch, getCalendarResizeDeltaSteps, getCalendarResizeRange, getCalendarSelectionRange, getCalendarSessionRange, getCalendarSessionRanges, getCalendarTaskTime, isCalendarTaskDueOnlyOnDay, layoutCalendarEvents } from "./calendar.ts"
import { dateTimeLocalDateKey, dateTimeLocalInputValue, dateTimeLocalNextDayStartValue, isoDate, localDateTimeInputToISO } from "./dates.ts"
import type { Task, TimeSession } from "./types.ts"

const task: Task = {
  id: "task-1", title: "Задача", status: "planned", priority: "none",
  createdAt: "2026-11-27T00:00:00", updatedAt: "2026-11-27T00:00:00",
  startAt: "2026-11-27T09:00", endAt: "2026-11-27T10:30",
}

test("reads local task time", () => {
  assert.equal(getCalendarTaskTime(task), "09:00")
  assert.equal(getCalendarTaskTime({ ...task, startAt: undefined }), undefined)
})

test("datetime-local task editor round-trips timestamps in the browser timezone", () => {
  const previousTimezone = process.env.TZ
  process.env.TZ = "Europe/Amsterdam"
  try {
    assert.equal(dateTimeLocalInputValue("2026-06-01T08:00:00.000Z"), "2026-06-01T10:00")
    assert.equal(localDateTimeInputToISO("2026-06-01T10:00"), "2026-06-01T08:00:00.000Z")
    assert.equal(localDateTimeInputToISO("2026-03-29T02:30"), "2026-03-29T01:30:00.000Z")
    assert.equal(dateTimeLocalInputValue("2026-03-29T01:30:00.000Z"), "2026-03-29T03:30")
    assert.equal(localDateTimeInputToISO("2026-10-25T02:30"), "2026-10-25T00:30:00.000Z")
    assert.equal(dateTimeLocalNextDayStartValue("2026-03-29T21:30:00.000Z"), "2026-03-30T00:00")
    assert.equal(dateTimeLocalNextDayStartValue("2026-10-25T22:30:00.000Z"), "2026-10-26T00:00")
    assert.equal(dateTimeLocalNextDayStartValue(undefined), "")
    assert.equal(dateTimeLocalInputValue(undefined), "")
    assert.equal(dateTimeLocalInputValue("2026-06-01"), "2026-06-01T00:00")
    assert.equal(localDateTimeInputToISO(""), undefined)
    assert.equal(localDateTimeInputToISO("not-a-date"), undefined)
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
})

test("a task deadline does not make its scheduled time block appear on the deadline day", () => {
  const planned = {
    ...task,
    scheduledDate: "2026-11-27",
    dueDate: "2026-11-28",
    startAt: "2026-11-27T09:00",
    endAt: "2026-11-27T10:30",
  }

  assert.equal(isCalendarTaskDueOnlyOnDay(planned, "2026-11-27"), false)
  assert.equal(isCalendarTaskDueOnlyOnDay(planned, "2026-11-28"), true)
  assert.equal(getCalendarTaskTime(planned, "2026-11-27"), "09:00")
  assert.equal(getCalendarTaskTime(planned, "2026-11-28"), undefined)
})

test("offset timestamps are assigned to their local calendar day in counts and activity markers", () => {
  const startAt = "2026-11-27T23:30:00-05:00"
  const localDay = dateTimeLocalDateKey(startAt)!
  const datePrefix = startAt.slice(0, 10)
  const offsetTask: Task = {
    ...task,
    id: "offset-calendar-task",
    scheduledDate: undefined,
    dueDate: datePrefix,
    startAt,
    endAt: "2026-11-28T01:00:00-05:00",
  }

  assert.equal(localDay, isoDate(new Date(startAt)))
  assert.equal(dateTimeLocalDateKey("2026-11-27"), "2026-11-27")
  assert.equal(dateTimeLocalDateKey(undefined), undefined)
  assert.equal(isCalendarTaskDueOnlyOnDay(offsetTask, localDay), false)
  assert.equal(isCalendarTaskDueOnlyOnDay(offsetTask, datePrefix), localDay !== datePrefix)

  const counts = getCalendarDayTaskCounts([offsetTask])
  assert.equal(counts.get(localDay), 1)
  if (localDay !== datePrefix) assert.equal(counts.get(datePrefix), 1)

  const days = [...new Set([localDay, datePrefix])]
  const activity = getCalendarDayActivity([offsetTask], [], days, () => false)
  assert.equal(activity.get(localDay)?.scheduled, 1)
  assert.equal(activity.get(localDay)?.timeBlocks, 1)
  if (localDay !== datePrefix) {
    assert.equal(activity.get(datePrefix)?.scheduled, 0)
    assert.equal(activity.get(datePrefix)?.deadlines, 1)
  }

  const completionTasks: Task[] = [
    {
      ...offsetTask,
      id: "completed-at-offset",
      scheduledDate: undefined,
      dueDate: undefined,
      startAt: undefined,
      endAt: undefined,
      completedAt: startAt,
    },
    {
      ...offsetTask,
      id: "updated-at-offset",
      scheduledDate: undefined,
      dueDate: undefined,
      startAt: undefined,
      endAt: undefined,
      completedAt: undefined,
      updatedAt: startAt,
    },
  ]
  const completionActivity = getCalendarDayActivity(completionTasks, [], days, () => true)
  assert.equal(completionActivity.get(localDay)?.completed, 2)
  if (localDay !== datePrefix) {
    assert.equal(completionActivity.get(datePrefix)?.completed, 0)
  }
})

test("calendar day counts include start-time dates and de-duplicate schedule/deadline dates", () => {
  const scheduled = {
    ...task,
    id: "scheduled-count",
    scheduledDate: undefined,
    dueDate: "2026-11-27",
    startAt: "2026-11-27T09:00",
  }
  const split = {
    ...task,
    id: "split-count",
    scheduledDate: "2026-11-27",
    dueDate: "2026-11-28",
  }
  const counts = getCalendarDayTaskCounts([
    scheduled,
    split,
    { ...split, id: "archived-count", scheduledDate: "2026-11-29", archived: true },
    { ...split, id: "deleted-count", scheduledDate: "2026-11-30", deletedAt: "2026-11-26T12:00" },
    scheduled,
  ])

  assert.equal(counts.get("2026-11-27"), 2)
  assert.equal(counts.get("2026-11-28"), 1)
  assert.equal(counts.has("2026-11-29"), false)
  assert.equal(counts.has("2026-11-30"), false)
})

test("moving a task preserves its duration and updates its date", () => {
  assert.deepEqual(getCalendarDropPatch(task, "2026-11-28", 11 * 60), {
    scheduledDate: "2026-11-28",
    startAt: "2026-11-28T11:00",
    endAt: "2026-11-28T12:30",
    allDay: false,
  })
})

test("late calendar drops keep the entire time block within the destination day", () => {
  const twoHourTask = {
    ...task,
    startAt: "2026-11-27T09:00",
    endAt: "2026-11-27T11:00",
  }

  assert.deepEqual(getCalendarDropPatch(twoHourTask, "2026-11-28", 23 * 60 + 30), {
    scheduledDate: "2026-11-28",
    startAt: "2026-11-28T22:00",
    endAt: "2026-11-29T00:00",
    allDay: false,
  })
})

test("tasks without a previous time receive a one-hour slot", () => {
  assert.deepEqual(getCalendarDropPatch({ ...task, startAt: undefined, endAt: undefined }, "2026-11-28", 8 * 60 + 30), {
    scheduledDate: "2026-11-28",
    startAt: "2026-11-28T08:30",
    endAt: "2026-11-28T09:30",
    allDay: false,
  })
})

test("moving a timed task from the month view keeps its clock time", () => {
  assert.deepEqual(getCalendarDayDropPatch(task, "2026-11-29"), {
    scheduledDate: "2026-11-29",
    startAt: "2026-11-29T09:00",
    endAt: "2026-11-29T10:30",
    allDay: false,
  })
})



test("overlapping calendar events are laid out side by side", () => {
  const layout = layoutCalendarEvents([
    { id: "a", start: 9 * 60, end: 12 * 60 },
    { id: "b", start: 10 * 60, end: 11 * 60 },
    { id: "c", start: 11 * 60, end: 13 * 60 },
  ])
  assert.equal(layout.length, 3)
  assert.deepEqual(layout.map((item) => [item.id, item.column, item.columns]), [
    ["a", 0, 2],
    ["b", 1, 2],
    ["c", 1, 2],
  ])
})

test("three events which overlap at the same time receive three columns", () => {
  const layout = layoutCalendarEvents([
    { id: "a", start: 9 * 60, end: 11 * 60 },
    { id: "b", start: 9 * 60 + 15, end: 10 * 60 + 15 },
    { id: "c", start: 9 * 60 + 30, end: 10 * 60 + 30 },
  ])
  assert.deepEqual(layout.map((item) => item.columns), [3, 3, 3])
  layout.forEach((item, index) => assert.ok(Math.abs(item.leftPercent - [0, 100 / 3, 200 / 3][index]) < 1e-9))
})

test("adjacent calendar events can reuse the same full-width column", () => {
  const layout = layoutCalendarEvents([
    { id: "first", start: 8 * 60, end: 9 * 60 },
    { id: "second", start: 9 * 60, end: 10 * 60 },
  ])
  assert.deepEqual(layout.map((item) => [item.column, item.columns, item.widthPercent]), [
    [0, 1, 100],
    [0, 1, 100],
  ])
})

test("calendar quick-create range reports the real midnight boundary after snapping", () => {
  assert.deepEqual(getCalendarCreateRange(23 * 60, 60), {
    start: 23 * 60,
    end: 24 * 60,
  })

  assert.deepEqual(getCalendarCreateRange(9 * 60, 14 * 60 + 59), {
    start: 9 * 60,
    end: 24 * 60,
  })

  assert.deepEqual(getCalendarCreateRange(23 * 60 + 58, 60), {
    start: 23 * 60 + 45,
    end: 24 * 60,
  })

  assert.deepEqual(getCalendarCreateRange(23 * 60 + 30, 10), {
    start: 23 * 60 + 30,
    end: 23 * 60 + 45,
  })
})

test("calendar create and resize patches preserve a minimum 15-minute duration", () => {
  assert.deepEqual(getCalendarCreatePatch("2026-11-28", 8 * 60 + 7), {
    scheduledDate: "2026-11-28",
    startAt: "2026-11-28T08:00",
    endAt: "2026-11-28T09:00",
    allDay: false,
  })
  assert.deepEqual(getCalendarResizePatch(task, "2026-11-28", 8 * 60, 8 * 60), {
    scheduledDate: "2026-11-28",
    startAt: "2026-11-28T08:00",
    endAt: "2026-11-28T08:15",
    allDay: false,
  })
})

test("calendar resize preview snaps both edges and preserves a minimum duration", () => {
  assert.deepEqual(getCalendarResizeRange(9 * 60, 10 * 60 + 30, "start", -2, 15), {
    start: 8 * 60 + 30,
    end: 10 * 60 + 30,
  })
  assert.deepEqual(getCalendarResizeRange(9 * 60, 10 * 60 + 30, "start", 20, 15), {
    start: 10 * 60 + 15,
    end: 10 * 60 + 30,
  })
  assert.deepEqual(getCalendarResizeRange(9 * 60, 10 * 60 + 30, "end", 2, 15), {
    start: 9 * 60,
    end: 11 * 60,
  })
  assert.deepEqual(getCalendarResizeRange(9 * 60, 10 * 60 + 30, "end", -20, 15), {
    start: 9 * 60,
    end: 9 * 60 + 15,
  })
  assert.deepEqual(getCalendarResizeRange(23 * 60 + 45, 24 * 60, "end", 4, 15), {
    start: 23 * 60 + 45,
    end: 24 * 60,
  })
})

test("calendar resize includes scroll displacement while the pointer stays near a viewport edge", () => {
  assert.equal(getCalendarResizeDeltaSteps(220, 200, 520, 400, 20), 7)
  assert.equal(getCalendarResizeDeltaSteps(180, 200, 400, 400, 20), -1)
  assert.equal(getCalendarResizeDeltaSteps(200, 200, 460, 400, 20), 3)
  assert.equal(getCalendarResizeDeltaSteps(200, 200, 340, 400, 20), -3)
  assert.equal(getCalendarResizeDeltaSteps(Number.NaN, 200, 500, 400, 20), 0)
  assert.equal(getCalendarResizeDeltaSteps(200, 200, 500, 400, 0), 0)
})

test("calendar resize keyboard shortcuts change only the requested edge", () => {
  assert.deepEqual(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowUp", true, false), {
    start: 9 * 60,
    end: 10 * 60 + 15,
  })
  assert.deepEqual(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowDown", true, false), {
    start: 9 * 60,
    end: 10 * 60 + 45,
  })
  assert.deepEqual(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowUp", true, true), {
    start: 8 * 60 + 45,
    end: 10 * 60 + 30,
  })
  assert.deepEqual(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowDown", true, true), {
    start: 9 * 60 + 15,
    end: 10 * 60 + 30,
  })
  assert.equal(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowUp", false, false), null)
  assert.equal(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowUp", true, false, 15, true, false), null)
  assert.equal(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowUp", true, false, 15, false, true), null)
  assert.equal(getCalendarKeyboardResizeRange(9 * 60, 10 * 60 + 30, "ArrowLeft", true, false), null)
  assert.deepEqual(getCalendarKeyboardResizeRange(23 * 60 + 45, 24 * 60, "ArrowDown", true, false), {
    start: 23 * 60 + 45,
    end: 24 * 60,
  })
})


test("drag selection includes every half-hour slot in either direction and respects grid bounds", () => {
  assert.deepEqual(getCalendarSelectionRange(10 * 60, 2, 30, 6 * 60, 22 * 60), {
    start: 10 * 60,
    end: 11 * 60 + 30,
  })
  assert.deepEqual(getCalendarSelectionRange(10 * 60, -2, 30, 6 * 60, 22 * 60), {
    start: 9 * 60,
    end: 10 * 60 + 30,
  })
  assert.deepEqual(getCalendarSelectionRange(21 * 60 + 30, 9, 30, 6 * 60, 22 * 60), {
    start: 21 * 60 + 30,
    end: 22 * 60,
  })
})


test("quarter-hour snap supports precise selection and drop positions", () => {
  assert.deepEqual(getCalendarSelectionRange(9 * 60, 2, 15, 6 * 60, 22 * 60), {
    start: 9 * 60,
    end: 9 * 60 + 45,
  })
  assert.deepEqual(getCalendarSelectionRange(9 * 60, -2, 15, 6 * 60, 22 * 60), {
    start: 8 * 60 + 30,
    end: 9 * 60 + 15,
  })
  assert.equal(getCalendarDropMinutes(293, 100, 440, 6 * 60, 10 * 60, 15), 7 * 60 + 45)
  assert.equal(getCalendarDropMinutes(320, 100, 440, 6 * 60, 10 * 60, 60), 8 * 60)
})


test("month calendar keyboard movement follows days and the configured week boundaries", () => {
  assert.equal(getCalendarKeyboardDayOffset("ArrowLeft", "2026-11-29"), -1)
  assert.equal(getCalendarKeyboardDayOffset("ArrowRight", "2026-11-29"), 1)
  assert.equal(getCalendarKeyboardDayOffset("ArrowUp", "2026-11-29"), -7)
  assert.equal(getCalendarKeyboardDayOffset("ArrowDown", "2026-11-29"), 7)

  // Monday-first week: Sunday moves back six days to Home and stays put on End.
  assert.equal(getCalendarKeyboardDayOffset("Home", "2026-11-29", 1), -6)
  assert.equal(getCalendarKeyboardDayOffset("End", "2026-11-29", 1), 0)
  assert.equal(getCalendarKeyboardDayOffset("Home", "2026-12-01", 1), -1)
  assert.equal(getCalendarKeyboardDayOffset("End", "2026-12-01", 1), 5)

  // Sunday-first week.
  assert.equal(getCalendarKeyboardDayOffset("Home", "2026-11-29", 0), 0)
  assert.equal(getCalendarKeyboardDayOffset("End", "2026-11-29", 0), 6)
  assert.equal(getCalendarKeyboardDayOffset("PageDown", "2026-11-29"), null)
  assert.equal(getCalendarKeyboardDayOffset("ArrowLeft", "2026-02-31"), null)
})

test("PageUp and PageDown move the calendar by a month and Shift moves by a year", () => {
  assert.equal(getCalendarKeyboardMonthTarget("PageUp", "2026-03-31"), "2026-02-28")
  assert.equal(getCalendarKeyboardMonthTarget("PageDown", "2024-01-31"), "2024-02-29")
  assert.equal(getCalendarKeyboardMonthTarget("PageDown", "2026-12-31"), "2027-01-31")
  assert.equal(getCalendarKeyboardMonthTarget("PageUp", "2024-02-29", true), "2023-02-28")
  assert.equal(getCalendarKeyboardMonthTarget("PageDown", "2024-02-29", true), "2025-02-28")
  assert.equal(getCalendarKeyboardMonthTarget("PageDown", "2026-02-31"), null)
  assert.equal(getCalendarKeyboardMonthTarget("ArrowRight", "2026-11-29"), null)
})

test("fit-to-window computes a readable hour height from the available planner viewport", () => {
  assert.equal(getCalendarFitPixelsPerHour(656, 82, 6, 22), 35)
  assert.equal(getCalendarFitPixelsPerHour(240, 82, 6, 22), null)
  assert.equal(getCalendarFitPixelsPerHour(4000, 100, 6, 22), 243)
  assert.equal(getCalendarFitPixelsPerHour(402, 82, 6, 22), 20)
  assert.equal(getCalendarFitPixelsPerHour(656, 82, 22, 6), null)
})

test("completed time sessions are clipped to their local calendar day", () => {
  const session: TimeSession = {
    id: "session-1",
    createdAt: "2026-11-27T00:00:00",
    updatedAt: "2026-11-27T00:00:00",
    kind: "focus",
    startedAt: "2026-11-27T23:30:00",
    endedAt: "2026-11-28T01:00:00",
    durationMinutes: 90,
    title: "Ночная сессия",
  }
  assert.deepEqual(getCalendarSessionRange(session, "2026-11-27"), { start: 23 * 60 + 30, end: 24 * 60 })
  assert.deepEqual(getCalendarSessionRange(session, "2026-11-28"), { start: 0, end: 60 })
  assert.equal(getCalendarSessionRange(session, "2026-11-29"), null)
})


test("calendar session ranges stay aligned with local clock time after spring DST starts", () => {
  const previousTimezone = process.env.TZ
  process.env.TZ = "Europe/Amsterdam"
  try {
    const afterJump = {
      startedAt: "2026-03-29T01:15:00.000Z", // 03:15 local after the skipped hour
      endedAt: "2026-03-29T01:45:00.000Z",
    }
    assert.deepEqual(getCalendarSessionRanges(afterJump, "2026-03-29"), [
      { start: 3 * 60 + 15, end: 3 * 60 + 45 },
    ])

    const crossingTransition = {
      startedAt: "2026-03-29T00:30:00.000Z", // 01:30 local
      endedAt: "2026-03-29T01:30:00.000Z", // 03:30 local
    }
    assert.deepEqual(getCalendarSessionRanges(crossingTransition, "2026-03-29"), [
      { start: 90, end: 120 },
      { start: 180, end: 210 },
    ])
    assert.deepEqual(getCalendarSessionRange(crossingTransition, "2026-03-29"), {
      start: 90,
      end: 210,
    })
    const activity = getCalendarDayActivity(
      [],
      [{ id: "spring-session", createdAt: "2026-03-29T00:00:00Z", updatedAt: "2026-03-29T00:00:00Z", kind: "focus", ...crossingTransition, durationMinutes: 60 }],
      ["2026-03-29"],
      () => false,
    )
    assert.equal(activity.get("2026-03-29")?.sessions, 1)
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
})

test("calendar session ranges preserve both sides of the repeated fall DST hour", () => {
  const previousTimezone = process.env.TZ
  process.env.TZ = "Europe/Amsterdam"
  try {
    const repeatedHour = {
      startedAt: "2026-10-25T00:30:00.000Z", // 02:30 CEST, before clocks move back
      endedAt: "2026-10-25T01:30:00.000Z", // 02:30 CET, after clocks move back
    }
    assert.deepEqual(getCalendarSessionRanges(repeatedHour, "2026-10-25"), [
      { start: 150, end: 180 },
      { start: 120, end: 150 },
    ])
    assert.deepEqual(getCalendarSessionRange(repeatedHour, "2026-10-25"), {
      start: 120,
      end: 180,
    })

    const afterJump = {
      startedAt: "2026-10-25T02:15:00.000Z", // 03:15 local after the repeated hour
      endedAt: "2026-10-25T02:45:00.000Z",
    }
    assert.deepEqual(getCalendarSessionRanges(afterJump, "2026-10-25"), [
      { start: 3 * 60 + 15, end: 3 * 60 + 45 },
    ])
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
})

test("touch drag auto-scroll accelerates near the calendar viewport edges", () => {
  assert.equal(getCalendarAutoScrollDelta(180, 100, 500), 0)
  assert.equal(getCalendarAutoScrollDelta(164, 100, 500), 0)
  assert.ok(getCalendarAutoScrollDelta(132, 100, 500) < 0)
  assert.equal(getCalendarAutoScrollDelta(100, 100, 500), -18)
  assert.equal(getCalendarAutoScrollDelta(500, 100, 500), 18)
  assert.ok(getCalendarAutoScrollDelta(468, 100, 500) > 0)
  assert.equal(getCalendarAutoScrollDelta(80, 100, 500), -18)
  assert.equal(getCalendarAutoScrollDelta(180, 100, 100), 0)
  assert.equal(getCalendarAutoScrollDelta(Number.NaN, 100, 500), 0)
  assert.equal(getCalendarAutoScrollDelta(100, 100, 500, 48, 12), -12)
})

test("touch drop positions resolve to half-hour slots even over event cards", () => {
  assert.equal(getCalendarDropMinutes(100, 100, 440, 6 * 60, 11 * 60), 6 * 60)
  assert.equal(getCalendarDropMinutes(320, 100, 440, 6 * 60, 11 * 60), 8 * 60 + 30)
  assert.equal(getCalendarDropMinutes(540, 100, 440, 6 * 60, 11 * 60), 10 * 60 + 30)
  assert.equal(getCalendarDropMinutes(540, 100, 0, 6 * 60, 11 * 60), null)
})


test("mini calendar activity separates planned tasks, deadlines, completions and time blocks", () => {
  const tasks: Task[] = [
    { ...task, id: "scheduled", scheduledDate: "2026-11-28", startAt: "2026-11-28T09:00", endAt: "2026-11-28T10:00" },
    { ...task, id: "due", scheduledDate: undefined, startAt: undefined, endAt: undefined, dueDate: "2026-11-28" },
    { ...task, id: "completed", scheduledDate: undefined, startAt: undefined, endAt: undefined, status: "done", completedAt: "2026-11-29T11:00" },
    { ...task, id: "done-fallback", scheduledDate: undefined, startAt: undefined, endAt: undefined, status: "done", completedAt: undefined, updatedAt: "2026-11-29T12:00" },
    { ...task, id: "archived", scheduledDate: "2026-11-28", archived: true },
  ]
  const sessions: TimeSession[] = [
    {
      id: "session-cross-midnight",
      createdAt: "2026-11-28T00:00:00",
      updatedAt: "2026-11-28T00:00:00",
      kind: "focus",
      startedAt: "2026-11-28T23:30:00",
      endedAt: "2026-11-29T00:30:00",
      durationMinutes: 60,
    },
  ]
  const activity = getCalendarDayActivity(tasks, sessions, ["2026-11-28", "2026-11-29"], (status) => status === "done")

  assert.deepEqual(activity.get("2026-11-28"), {
    scheduled: 1,
    deadlines: 1,
    completed: 0,
    timeBlocks: 1,
    sessions: 1,
  })
  assert.deepEqual(activity.get("2026-11-29"), {
    scheduled: 0,
    deadlines: 0,
    completed: 2,
    timeBlocks: 0,
    sessions: 1,
  })
})

test("mini calendar activity de-duplicates tasks and ignores dates outside the displayed month", () => {
  const duplicate = { ...task, id: "same-task", scheduledDate: "2026-11-28" }
  const activity = getCalendarDayActivity(
    [duplicate, duplicate, { ...task, id: "outside", dueDate: "2026-12-01" }],
    [],
    ["2026-11-28"],
    () => false,
  )
  assert.deepEqual(activity.get("2026-11-28"), {
    scheduled: 1,
    deadlines: 0,
    completed: 0,
    timeBlocks: 0,
    sessions: 0,
  })
})


test("agenda chunk loading adds seven days but never exceeds the 365-day window", () => {
  assert.equal(getAgendaLoadIncrement(0), 7)
  assert.equal(getAgendaLoadIncrement(358), 7)
  assert.equal(getAgendaLoadIncrement(364), 1)
  assert.equal(getAgendaLoadIncrement(365), 0)
  assert.equal(getAgendaLoadIncrement(500), 0)
  assert.equal(getAgendaLoadIncrement(0, 10, 25), 10)
})
