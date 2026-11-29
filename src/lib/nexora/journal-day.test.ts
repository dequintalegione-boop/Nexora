import test from "node:test"
import assert from "node:assert/strict"
import {
  doneTasksForDate,
  habitsForDate,
  isHabitDone,
  openTasksForDate,
  overdueOpenTasks,
  tasksForDate,
} from "./journal-day.ts"
import type { Habit, HabitLog, Task } from "./types.ts"

const habit = (partial: Partial<Habit> & { id: string; title: string }): Habit => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  measurementType: "boolean",
  schedule: { days: [1, 2, 3, 4, 5] },
  active: true,
  ...partial,
})

const task = (partial: Partial<Task> & { id: string; title: string }): Task => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "todo",
  priority: "none",
  ...partial,
})

// 2026-11-25 is Wednesday (UTC weekday 3)
test("habitsForDate respects schedule weekday", () => {
  const list = habitsForDate(
    [
      habit({ id: "1", title: "Weekday", schedule: { days: [1, 2, 3, 4, 5] } }),
      habit({ id: "2", title: "Sunday only", schedule: { days: [0] } }),
    ],
    "2026-11-25",
  )
  assert.equal(list.length, 1)
  assert.equal(list[0]!.id, "1")
})

test("tasksForDate by scheduled and due", () => {
  const tasks = [
    task({ id: "1", title: "A", scheduledDate: "2026-11-25" }),
    task({ id: "2", title: "B", dueDate: "2026-11-25" }),
    task({ id: "3", title: "C", scheduledDate: "2026-11-26" }),
  ]
  assert.equal(tasksForDate(tasks, "2026-11-25").length, 2)
  assert.equal(openTasksForDate(tasks, "2026-11-25").length, 2)
  assert.equal(
    doneTasksForDate(
      [task({ id: "4", title: "D", scheduledDate: "2026-11-25", status: "done" })],
      "2026-11-25",
    ).length,
    1,
  )
})

test("overdueOpenTasks", () => {
  const list = overdueOpenTasks(
    [
      task({ id: "1", title: "Late", dueDate: "2026-11-20", status: "in_progress" }),
      task({ id: "2", title: "Ok", dueDate: "2026-11-26" }),
    ],
    "2026-11-25",
  )
  assert.equal(list.length, 1)
  assert.equal(list[0]!.id, "1")
})

test("isHabitDone", () => {
  assert.equal(isHabitDone(undefined), false)
  assert.equal(isHabitDone({ id: "1", habitId: "h", date: "2026-11-25", value: true, createdAt: "", updatedAt: "" } satisfies HabitLog), true)
  assert.equal(isHabitDone({ id: "1", habitId: "h", date: "2026-11-25", value: false, skipped: true, createdAt: "", updatedAt: "" }), false)
})


test("habitsForDate respects active date bounds", () => {
  const list = habitsForDate(
    [
      habit({ id: "before", title: "Not started", startDate: "2026-11-26" }),
      habit({ id: "inside", title: "Active", startDate: "2026-11-25", endDate: "2026-11-25" }),
      habit({ id: "ended", title: "Expired", endDate: "2026-11-24" }),
    ],
    "2026-11-25",
  )
  assert.deepEqual(list.map((item) => item.id), ["inside"])
})

test("numeric and duration habits require reaching the target to be done", () => {
  const numeric = habit({
    id: "pages",
    title: "Read",
    measurementType: "number",
    targetValue: 20,
  })
  const log = (value: number): HabitLog => ({
    id: "log",
    habitId: numeric.id,
    date: "2026-11-25",
    value,
    createdAt: "",
    updatedAt: "",
  })
  assert.equal(isHabitDone(log(12), numeric), false)
  assert.equal(isHabitDone(log(20), numeric), true)
})
