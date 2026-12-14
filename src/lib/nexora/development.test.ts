import test from "node:test"
import assert from "node:assert/strict"
import {
  activityPeriods,
  radarRows,
  developmentMap,
  fitsBudget,
  focusCandidate,
  plannedMinutes,
  weekLoad,
} from "./development.ts"
import type { Task, Settings } from "./types.ts"

const settings = {} as Settings
const task = (patch: Partial<Task>) => ({ id: "t", status: "planned", ...patch }) as Task

test("budget uses a positive estimate or timed interval and never assumes unknown work is free", () => {
  const block = task({ startAt: "2026-12-30T23:45:00Z", endAt: "2026-12-31T00:15:00Z" })
  assert.equal(plannedMinutes(block), 30)
  assert.equal(plannedMinutes({ ...block, allDay: true }), undefined)
  assert.equal(fitsBudget(block, 30), true)
  assert.equal(fitsBudget(block, 29), false)
  assert.equal(fitsBudget(task({}), 0), false)
  assert.equal(fitsBudget(task({}), undefined), true)
  assert.equal(focusCandidate(task({ status: "done" }), settings), false)
  assert.equal(focusCandidate(task({ archived: true }), settings), false)
})
test("seven days include virtual repeats once, skip exclusions and respect the year boundary", () => {
  const tasks = [
    task({
      scheduledDate: "2026-12-30",
      estimatedMinutes: 20,
      recurrenceRule: { frequency: "daily", interval: 1 },
      skippedOccurrences: ["2026-12-31"],
    }),
    task({
      id: "saved",
      recurrenceParentId: "t",
      occurrenceDate: "2027-01-01",
      scheduledDate: "2027-01-01",
      estimatedMinutes: 10,
    }),
    task({ id: "unestimated", dueDate: "2026-12-30" }),
    task({ id: "finished", scheduledDate: "2026-12-31", status: "done", estimatedMinutes: 200 }),
  ]
  const before = structuredClone(tasks)
  const days = weekLoad(tasks, "2026-12-30", settings)
  assert.deepEqual(
    days.map((d) => d.minutes),
    [20, 0, 10, 20, 20, 20, 20],
  )
  assert.equal(days[0].unknown, 1)
  assert.deepEqual(tasks, before)
})
test("map respects inclusive local days and counts each session once without estimates or breaks", () => {
  const startedAt = "2026-12-09T12:00:00"
  const data = {
    settings,
    directions: [
      { id: "a", order: 0 },
      { id: "b", order: 1 },
    ],
    projects: [
      { id: "one", directionId: "a" },
      { id: "two", directionId: "b" },
    ],
    tasks: [
      task({ status: "done", completedAt: startedAt, projectIds: ["one", "two"], estimatedMinutes: 90 }),
      task({ id: "old", directionId: "a", completedAt: "2026-12-08T12:00:00", status: "done" }),
    ],
    sessions: [
      { startedAt, taskId: "t", durationMinutes: 10, kind: "focus" },
      { startedAt, taskId: "t", durationMinutes: 15, kind: "break" },
      { startedAt, taskId: "t", projectId: "two", kind: "free", durationMinutes: 5 },
    ],
    goals: [{ id: "g", projectIds: ["two"] }],
  } as Parameters<typeof developmentMap>[0]
  const rows = developmentMap(data, "2026-12-15", 7)
  assert.deepEqual(
    rows.map((r) => [r.minutes, r.tasks.length, r.goals.length]),
    [
      [10, 1, 0],
      [5, 0, 1],
    ],
  )
  assert.equal(developmentMap(data, "2026-12-15", 30)[0].tasks.length, 2)
})

test("equal activity windows are adjacent across leap days and year boundaries", () => {
  assert.deepEqual(activityPeriods("2024-03-01", 7), {
    first: "2024-02-24",
    last: "2024-03-01",
    previousFirst: "2024-02-17",
    previousLast: "2024-02-23",
  })
  for (const period of [7, 30, 90] as const) {
    const today = "2027-01-02"
    const offset = (d: number) => new Date(Date.parse(today) + d * 86400000).toISOString().slice(0, 10)
    const days = [-2 * period, 1 - 2 * period, -period, 1 - period, 0, 1]
    const data = {
      settings,
      directions: [{ id: "d", order: 0 }],
      projects: [],
      goals: [],
      tasks: [task({ directionId: "d", estimatedMinutes: 500 })],
      sessions: days.map((day, i) => ({
        kind: "focus",
        taskId: "t",
        startedAt: offset(day) + "T12:00:00",
        durationMinutes: 2 ** i,
      })),
    } as Parameters<typeof developmentMap>[0]
    const [row] = developmentMap(data, today, period)
    assert.equal(row.previousMinutes, 6)
    assert.equal(row.minutes, 24)
    assert.equal(row.sessions.length, 2)
    assert.deepEqual(developmentMap({ ...data, directions: [] }, today, period), [])
  }
})

test("radar counts unique completed tasks by local completion date without reallocating hidden directions", () => {
  const done = task({
    id: "one",
    status: "done",
    completedAt: "2026-12-09T00:00:00",
    projectIds: ["a", "b"],
    directionId: "second",
  })
  const data = {
    settings,
    directions: [
      { id: "first", order: 0 },
      { id: "second", order: 1 },
    ],
    projects: [
      { id: "a", directionId: "first" },
      { id: "b", directionId: "second" },
    ],
    goals: [],
    sessions: [],
    tasks: [
      done,
      done,
      { ...done, id: "two", directionId: undefined, completedAt: "2026-12-08T23:59:59" },
      { ...done, id: "three", completedAt: "2026-12-02" },
      { ...done, id: "old", completedAt: "2026-12-01" },
      { ...done, id: "open", status: "in_progress" },
      { ...done, id: "deleted", deletedAt: "2026-12-12" },
      { ...done, id: "future", completedAt: "2026-12-16" },
      { ...done, id: "missing", completedAt: undefined },
    ],
  } as Parameters<typeof radarRows>[0]
  const before = structuredClone(data)
  const read = (period: 7 | 30 | 90, hiddenIds: string[] = []) =>
    radarRows(data, "2026-12-15", { mode: "tasks", period, hiddenIds }).map((r) => [r.value, r.previous])
  assert.deepEqual(read(7), [
    [0, 1],
    [1, 1],
  ])
  assert.deepEqual(read(7, ["second"]), [[0, 1]])
  assert.deepEqual(read(7, ["first", "second"]), [])
  assert.deepEqual(read(30), [
    [1, 0],
    [3, 0],
  ])
  assert.deepEqual(read(90), read(30))
  assert.deepEqual(data, before)
})
