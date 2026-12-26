import test from "node:test"
import assert from "node:assert/strict"
import {
  canDragCalendarTask,
  getCalendarDayScrollLeft,
  getCalendarQuickCreateRange,
  getCalendarKeyboardSlotTarget,
  getCalendarKeyboardMoveTarget,
  getCalendarKeyboardDayMoveTarget,
  getCalendarKeyboardTaskMovePatch,
  getCalendarEventColor,
  getCalendarEventValueColor,
  normalizeCalendarEventColorMode,
  formatCalendarDuration,
  getCalendarContextMenuPosition,
  getCalendarPasteTask,
  formatRange,
  isTaskOnDay,
  calendarTaskMatchesDirection,
  localTimeLabel,
  monthName,
  taskMinutes,
} from "./calendar-display.ts"
import type { Task } from "./types.ts"

const task: Task = {
  id: "calendar-task",
  title: "Задача календаря",
  status: "planned",
  priority: "none",
  createdAt: "2026-11-27T00:00:00",
  updatedAt: "2026-11-27T00:00:00",
}

test("calendar time labels clamp to the visible day boundaries", () => {
  assert.equal(localTimeLabel(-15), "00:00")
  assert.equal(localTimeLabel(90), "01:30")
  assert.equal(localTimeLabel(24 * 60), "24:00")
  assert.equal(localTimeLabel(24 * 60 + 30), "24:00")
  assert.equal(formatRange(9 * 60, 10 * 60 + 30), "09:00 - 10:30")
})

test("calendar time blocks use their explicit duration or a one-hour default", () => {
  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T09:00:00",
    endAt: "2026-11-27T10:30:00",
  }), { start: 540, end: 630 })

  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T09:00:00",
  }), { start: 540, end: 600 })

  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T09:00:00",
    endAt: "2026-11-27T08:00:00",
  }), { start: 540, end: 555 })
})

test("late and overnight calendar time blocks never extend past midnight", () => {
  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T23:30:00",
    endAt: "2026-11-28T01:00:00",
  }), { start: 1410, end: 1440 })

  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T23:55:00",
  }), { start: 1435, end: 1440 })

  assert.deepEqual(taskMinutes({
    ...task,
    startAt: "2026-11-27T22:00:00",
    endAt: "2026-11-28T02:00:00",
  }), { start: 1320, end: 1440 })
})

test("calendar time blocks ignore missing, invalid and all-day starts", () => {
  assert.equal(taskMinutes(task), null)
  assert.equal(taskMinutes({ ...task, startAt: "not-a-date" }), null)
  assert.equal(taskMinutes({ ...task, startAt: "2026-11-27T09:00:00", allDay: true }), null)
  assert.equal(taskMinutes({
    ...task,
    startAt: "2026-11-27T09:00:00",
    dueDate: "2026-11-28",
  }, "2026-11-28"), null)
})

test("calendar task visibility respects scheduled dates, deadlines and archive state", () => {
  assert.equal(isTaskOnDay({ ...task, scheduledDate: "2026-11-27" }, "2026-11-27"), true)
  assert.equal(isTaskOnDay({ ...task, dueDate: "2026-11-27" }, "2026-11-27"), true)
  assert.equal(isTaskOnDay({ ...task, startAt: "2026-11-27T09:00:00" }, "2026-11-27"), true)
  assert.equal(isTaskOnDay({ ...task, scheduledDate: "2026-11-27", archived: true }, "2026-11-27"), false)
  assert.equal(isTaskOnDay({ ...task, scheduledDate: "2026-11-27", deletedAt: "2026-11-28T00:00:00" }, "2026-11-27"), false)
  assert.equal(isTaskOnDay(task, "2026-11-27"), false)
})

test("calendar direction filter prefers explicit task direction and inherits project direction", () => {
  const projects = [
    { id: "work-project", directionId: "work" },
    { id: "health-project", directionId: "health" },
    { id: "shared-project", directionId: "work" },
  ]

  assert.equal(calendarTaskMatchesDirection(task, "", projects), true)
  assert.equal(calendarTaskMatchesDirection({ ...task, directionId: "health" }, "health", projects), true)
  assert.equal(calendarTaskMatchesDirection({ ...task, directionId: "health", projectId: "work-project" }, "work", projects), false)
  assert.equal(calendarTaskMatchesDirection({ ...task, projectId: "work-project" }, "work", projects), true)
  assert.equal(calendarTaskMatchesDirection({ ...task, projectIds: ["health-project", "shared-project"] }, "work", projects), true)
  assert.equal(calendarTaskMatchesDirection({ ...task, projectId: "health-project" }, "work", projects), false)
  assert.equal(calendarTaskMatchesDirection(task, "work", projects), false)
})

test("generated recurrence tasks can only be dragged when their occurrence is addressable", () => {
  assert.equal(canDragCalendarTask(task), true)
  assert.equal(canDragCalendarTask({ ...task, virtualOccurrence: true }), false)
  assert.equal(canDragCalendarTask({
    ...task,
    virtualOccurrence: true,
    recurrenceParentId: "series-1",
    occurrenceDate: "2026-11-27",
  }), true)
})

test("quick-create defaults stay inside the configured calendar hours", () => {
  assert.deepEqual(getCalendarQuickCreateRange(8 * 60 + 25, true, 6, 22, 15), {
    start: 9 * 60,
    duration: 60,
  })

  assert.deepEqual(getCalendarQuickCreateRange(21 * 60 + 30, true, 6, 22, 15), {
    start: 21 * 60 + 45,
    duration: 15,
  })

  assert.deepEqual(getCalendarQuickCreateRange(17 * 60 + 40, true, 7, 18, 30), {
    start: 17 * 60 + 30,
    duration: 30,
  })

  assert.deepEqual(getCalendarQuickCreateRange(14 * 60, false, 10, 18, 60), {
    start: 10 * 60,
    duration: 60,
  })

  assert.deepEqual(getCalendarQuickCreateRange(14 * 60, false, 6, 22, 15), {
    start: 9 * 60,
    duration: 60,
  })
})

test("keyboard task movement preserves duration and stays within the day", () => {
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowLeft", true),
    { day: "2026-11-26", minutes: 9 * 60 })
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowRight", true),
    { day: "2026-11-28", minutes: 9 * 60 })
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowUp", true),
    { day: "2026-11-27", minutes: 8 * 60 + 45 })
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowDown", true),
    { day: "2026-11-27", minutes: 9 * 60 + 15 })
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 23 * 60, 90, "ArrowDown", true),
    { day: "2026-11-27", minutes: 22 * 60 + 30 })
  assert.equal(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowDown", false), null)
  assert.equal(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowDown", true, true), null)
  assert.equal(getCalendarKeyboardMoveTarget("2026-02-31", 9 * 60, 90, "ArrowRight", true), null)
  assert.deepEqual(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowRight", false, false, false, 15, true),
    { day: "2026-11-28", minutes: 9 * 60 })
  assert.equal(getCalendarKeyboardMoveTarget("2026-11-27", 9 * 60, 90, "ArrowRight", true, false, false, 15, true), null)
})

test("date-based calendar chips move to adjacent days with Ctrl/Cmd+Arrow keys", () => {
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowLeft", true), "2026-11-26")
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", true), "2026-11-28")
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-03-01", "ArrowLeft", true), "2026-02-28")
  assert.equal(getCalendarKeyboardDayMoveTarget("2028-03-01", "ArrowLeft", true), "2028-02-29")
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", false), null)
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", true, true), null)
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", true, false, true), null)
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", true, false, false, true), null)
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowRight", false, false, false, true), "2026-11-28")
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-11-27", "ArrowUp", true), null)
  assert.equal(getCalendarKeyboardDayMoveTarget("2026-02-31", "ArrowRight", true), null)
})

test("keyboard date moves preserve scheduled times and move due-only deadlines", () => {
  const timed = {
    ...task,
    scheduledDate: "2026-11-27",
    dueDate: "2026-11-27",
    startAt: "2026-11-27T09:15",
    endAt: "2026-11-27T10:45",
  }
  const timedPatch = getCalendarKeyboardTaskMovePatch(timed, "2026-11-27", "2026-11-28")
  assert.equal(timedPatch.scheduledDate, "2026-11-28")
  assert.equal(timedPatch.startAt, "2026-11-28T09:15")
  assert.equal(timedPatch.endAt, "2026-11-28T10:45")
  assert.equal(timedPatch.dueDate, undefined)

  const allDayPatch = getCalendarKeyboardTaskMovePatch({
    ...task,
    scheduledDate: "2026-11-27",
    allDay: true,
  }, "2026-11-27", "2026-11-28")
  assert.deepEqual(allDayPatch, { scheduledDate: "2026-11-28" })

  const dueOnlyPatch = getCalendarKeyboardTaskMovePatch({
    ...task,
    scheduledDate: "2026-11-25",
    dueDate: "2026-11-27",
  }, "2026-11-27", "2026-11-28")
  assert.deepEqual(dueOnlyPatch, { dueDate: "2026-11-28" })
})

test("keyboard navigation moves through time slots and adjacent days", () => {
  const days = ["2026-11-30", "2026-12-01", "2026-12-02"]

  assert.deepEqual(getCalendarKeyboardSlotTarget(days, days[0], 9 * 60 + 15, "ArrowUp", 6 * 60, 22 * 60, 15),
    { day: days[0], minutes: 9 * 60 })
  assert.deepEqual(getCalendarKeyboardSlotTarget(days, days[1], 9 * 60, "ArrowDown", 6 * 60, 22 * 60, 15),
    { day: days[1], minutes: 9 * 60 + 15 })
  assert.deepEqual(getCalendarKeyboardSlotTarget(days, days[1], 9 * 60, "ArrowLeft", 6 * 60, 22 * 60, 15),
    { day: days[0], minutes: 9 * 60 })
  assert.deepEqual(getCalendarKeyboardSlotTarget(days, days[1], 9 * 60, "ArrowRight", 6 * 60, 22 * 60, 15),
    { day: days[2], minutes: 9 * 60 })
  assert.equal(getCalendarKeyboardSlotTarget(days, days[0], 6 * 60, "ArrowUp", 6 * 60, 22 * 60, 15), null)
  assert.equal(getCalendarKeyboardSlotTarget(days, days[2], 22 * 60 - 15, "ArrowDown", 6 * 60, 22 * 60, 15), null)
  assert.equal(getCalendarKeyboardSlotTarget(days, days[0], 9 * 60, "ArrowLeft", 6 * 60, 22 * 60, 15), null)
  assert.equal(getCalendarKeyboardSlotTarget(days, days[2], 9 * 60, "ArrowRight", 6 * 60, 22 * 60, 15), null)
  assert.equal(getCalendarKeyboardSlotTarget(days, days[1], 9 * 60 + 5, "ArrowDown", 6 * 60, 22 * 60, 15), null)
  assert.equal(getCalendarKeyboardSlotTarget(days, days[1], 9 * 60, "Enter", 6 * 60, 22 * 60, 15), null)
})

test("selected calendar day is scrolled into view without hiding the sticky time column", () => {
  assert.equal(getCalendarDayScrollLeft({
    currentScrollLeft: 0,
    targetLeft: 360,
    targetRight: 512,
    containerLeft: 100,
    containerRight: 450,
    stickyColumnWidth: 56,
    maxScrollLeft: 770,
  }), 62)

  assert.equal(getCalendarDayScrollLeft({
    currentScrollLeft: 300,
    targetLeft: 80,
    targetRight: 232,
    containerLeft: 100,
    containerRight: 450,
    stickyColumnWidth: 56,
    maxScrollLeft: 770,
  }), 224)

  assert.equal(getCalendarDayScrollLeft({
    currentScrollLeft: 0,
    targetLeft: 156,
    targetRight: 308,
    containerLeft: 100,
    containerRight: 450,
    stickyColumnWidth: 56,
    maxScrollLeft: 770,
  }), 0)

  assert.equal(getCalendarDayScrollLeft({
    currentScrollLeft: 760,
    targetLeft: 460,
    targetRight: 612,
    containerLeft: 100,
    containerRight: 450,
    stickyColumnWidth: 56,
    maxScrollLeft: 770,
  }), 770)
})

test("calendar month labels use the Russian month name", () => {
  assert.equal(monthName(2026, 10), "ноябрь")
})


test("calendar event colors can be grouped by priority, status or project", () => {
  const sample = { ...task, priority: "high", status: "planned" }

  assert.equal(getCalendarEventColor(sample), "#ff8a1f")
  assert.equal(getCalendarEventColor(sample, "priority"), "#ff8a1f")
  assert.equal(getCalendarEventColor(sample, "status"), "#60a5fa")
  assert.equal(getCalendarEventColor({ ...sample, status: "done" }, "status"), "#34d399")
  assert.equal(
    getCalendarEventColor({ ...sample, status: "custom-review", priority: "low" }, "status"),
    getCalendarEventColor({ ...sample, status: "custom-review", priority: "critical" }, "status"),
  )

  const projectTask = { ...sample, projectId: "project-alpha" }
  const sameProjectDifferentTask = { ...sample, projectId: "project-alpha", priority: "low", status: "cancelled" }
  const anotherProject = { ...sample, projectId: "project-beta" }
  assert.equal(getCalendarEventColor(projectTask, "project"), getCalendarEventColor(sameProjectDifferentTask, "project"))
  assert.notEqual(getCalendarEventColor(projectTask, "project"), getCalendarEventColor(anotherProject, "project"))
  assert.equal(
    getCalendarEventColor({ ...sample, projectIds: ["project-beta"] }, "project"),
    getCalendarEventColor(anotherProject, "project"),
  )
  assert.equal(getCalendarEventColor({ ...sample, projectId: undefined, projectIds: undefined }, "project"), "#94a3b8")
})

test("custom calendar priorities receive stable colors instead of the no-priority color", () => {
  const customPriorityTask = { ...task, priority: "custom-urgent" as Task["priority"] }
  const sameCustomPriority = { ...task, priority: "custom-urgent" as Task["priority"], status: "done" }

  const color = getCalendarEventColor(customPriorityTask, "priority")
  assert.equal(color, getCalendarEventColor(sameCustomPriority, "priority"))
  assert.equal(getCalendarEventValueColor("custom-urgent", "priority"), color)
  assert.notEqual(color, getCalendarEventValueColor("none", "priority"))
})
test("invalid saved calendar event color modes fall back to priority", () => {
  assert.equal(normalizeCalendarEventColorMode("status"), "status")
  assert.equal(normalizeCalendarEventColorMode("project"), "project")
  assert.equal(normalizeCalendarEventColorMode("unknown"), "priority")
  assert.equal(normalizeCalendarEventColorMode(undefined), "priority")
})

test("calendar task color overrides grouping and rejects invalid stored values", () => {
  const task = { priority: "high", status: "done", projectId: "project-a" }
  for (const mode of ["priority", "status", "project"] as const) {
    assert.equal(getCalendarEventColor({ ...task, calendarColor: "#c026d3" }, mode), "#c026d3")
    assert.equal(getCalendarEventColor({ ...task, calendarColor: "invalid" }, mode), getCalendarEventColor(task, mode))
  }
})

test("calendar duration uses the displayed range and Russian hour/minute forms", () => {
  assert.equal(formatCalendarDuration(480, 510), "30 минут")
  assert.equal(formatCalendarDuration(480, 481), "1 минута")
  assert.equal(formatCalendarDuration(480, 502), "22 минуты")
  assert.equal(formatCalendarDuration(480, 539), "59 минут")
  assert.equal(formatCalendarDuration(480, 540), "1 час")
  assert.equal(formatCalendarDuration(480, 541), "1 час 1 минута")
  assert.equal(formatCalendarDuration(480, 570), "1 час 30 минут")
  assert.equal(formatCalendarDuration(480, 600), "2 часа")
  assert.equal(formatCalendarDuration(480, 602), "2 часа 2 минуты")
  assert.equal(formatCalendarDuration(480, 990), "8 часов 30 минут")
  assert.equal(formatCalendarDuration(0, 1440), "24 часа")
})


test("calendar context menu anchors by cursor and flips at viewport edges", () => {
  assert.deepEqual(getCalendarContextMenuPosition(400, 200, 220, 250, 1280, 720), {left:400,top:200})
  assert.deepEqual(getCalendarContextMenuPosition(1250, 690, 220, 250, 1280, 720), {left:1030,top:440})
  assert.deepEqual(getCalendarContextMenuPosition(3, 5, 220, 250, 1280, 720), {left:8,top:8})
})

test("copying a calendar occurrence pastes a standalone task retaining duration", () => {
  const source = {...task, title:"Sleep", scheduledDate:"2026-12-20", startAt:"2026-12-20T02:00",endAt:"2026-12-20T10:30",recurrenceParentId:"root",repeat:"daily" as const,completedAt:"2026-12-20T10:30",dueDate:"2026-12-20",status:"done" as const}
  const copy = getCalendarPasteTask(source,"2026-12-27",180)
  assert.equal(copy.title,"Sleep")
  assert.equal(copy.scheduledDate,"2026-12-27")
  assert.equal(copy.startAt,"2026-12-27T03:00")
  assert.equal(copy.endAt,"2026-12-27T11:30")
  assert.equal(copy.status,"planned")
  assert.equal(copy.id,undefined)
  assert.equal(copy.repeat,undefined)
  assert.equal(copy.recurrenceParentId,undefined)
  assert.equal(copy.completedAt,undefined)
  assert.equal(copy.dueDate,undefined)
  const allday = getCalendarPasteTask(source,"2026-12-28",null)
  assert.equal(allday.allDay,true)
  assert.equal(allday.startAt,undefined)
  assert.equal(source.startAt,"2026-12-20T02:00")
})
