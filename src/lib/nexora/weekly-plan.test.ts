import test from "node:test"
import assert from "node:assert/strict"
import { buildWeeklyPlan, buildWeeklyReview, weekBounds } from "./weekly-plan.ts"
import type { Task } from "./types.ts"

const baseTask = (partial: Partial<Task> & { id: string; title: string }): Task => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "todo",
  priority: "none",
  ...partial,
})

test("weekBounds Monday start", () => {
  const b = weekBounds("2026-11-29", 1)
  assert.equal(b.start, "2026-11-23")
  assert.equal(b.end, "2026-11-29")
  assert.equal(b.days.length, 7)
})

test("buildWeeklyPlan groups by day and lists deadlines", () => {
  const plan = buildWeeklyPlan({
    anchorDate: "2026-11-25",
    weekStartsOn: 1,
    tasks: [
      baseTask({ id: "1", title: "A", scheduledDate: "2026-11-25", estimatedMinutes: 30 }),
      baseTask({ id: "2", title: "B", dueDate: "2026-11-26", status: "in_progress" }),
      baseTask({ id: "3", title: "C", status: "inbox" }),
    ],
    projects: [],
    goals: [],
    directions: [],
    sessions: [],
  })
  assert.equal(plan.bounds.start, "2026-11-23")
  const wed = plan.byDay.find((d) => d.date === "2026-11-25")
  assert.ok(wed && wed.tasks.some((t) => t.id === "1"))
  assert.ok(plan.deadlines.some((t) => t.id === "2"))
  assert.ok(plan.unscheduledOpen.some((t) => t.id === "3"))
  assert.equal(plan.plannedMinutes, 30)
})

test("buildWeeklyReview completion rate", () => {
  const review = buildWeeklyReview({
    anchorDate: "2026-11-25",
    weekStartsOn: 1,
    tasks: [
      baseTask({ id: "1", title: "Done", scheduledDate: "2026-11-24", status: "done" }),
      baseTask({ id: "2", title: "Open", scheduledDate: "2026-11-25", status: "todo" }),
    ],
    habits: [],
    habitLogs: [],
    entries: [{ date: "2026-11-24", mood: 8, energy: 7 }],
    sessions: [],
    goals: [],
  })
  assert.equal(review.plannedCount, 2)
  assert.equal(review.completedCount, 1)
  assert.equal(review.completionRate, 50)
  assert.equal(review.moodAvg, 8)
})

test("project ranking attributes focus time through its linked task", () => {
  const projects = [
    {
      id: "p1",
      title: "Project with focus time",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
      status: "active" as const,
      priority: "medium" as const,
    },
    {
      id: "p2",
      title: "Project without focus time",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
      status: "active" as const,
      priority: "medium" as const,
    },
  ]
  const tasks = [
    baseTask({ id: "task-p1", title: "Task p1", projectId: "p1", status: "in_progress" }),
    baseTask({ id: "task-p2", title: "Task p2", projectId: "p2", status: "in_progress" }),
  ]
  const plan = buildWeeklyPlan({
    anchorDate: "2026-11-25",
    weekStartsOn: 1,
    tasks,
    projects,
    goals: [],
    directions: [],
    sessions: [
      {
        id: "session-p1",
        createdAt: "2026-11-25T09:00:00.000Z",
        updatedAt: "2026-11-25T10:00:00.000Z",
        kind: "focus",
        startedAt: "2026-11-25T09:00:00.000Z",
        endedAt: "2026-11-25T10:00:00.000Z",
        taskId: "task-p1",
        durationMinutes: 60,
      },
    ],
  })

  assert.equal(plan.priorityProjects[0]?.id, "p1")
})

test("buildWeeklyPlan uses the saved weekly capacity when supplied", () => {
  const plan = buildWeeklyPlan({
    anchorDate: "2026-11-25",
    weekStartsOn: 1,
    tasks: [],
    projects: [],
    goals: [],
    directions: [],
    sessions: [],
    availableMinutesPerWeek: 900,
  })
  assert.equal(plan.availableMinutesHint, 900)
})

test("buildWeeklyPlan clamps invalid weekly capacity safely", () => {
  const plan = buildWeeklyPlan({
    anchorDate: "2026-11-25",
    weekStartsOn: 1,
    tasks: [],
    projects: [],
    goals: [],
    directions: [],
    sessions: [],
    availableMinutesPerWeek: 20_000,
  })
  assert.equal(plan.availableMinutesHint, 10_080)
})
test("weekly outcome editor trims, de-duplicates and limits saved results", async () => {
  const { parseWeeklyOutcomes, formatWeeklyOutcomes } = await import("./weekly-plan.ts")
  assert.deepEqual(
    parseWeeklyOutcomes([
      "  Release MVP  ",
      "",
      "Write docs",
      "Release MVP",
      ...Array.from({ length: 14 }, (_, index) => "Result " + index),
    ].join("\n")),
    ["Release MVP", "Write docs", ...Array.from({ length: 10 }, (_, index) => "Result " + index)],
  )
  assert.equal(formatWeeklyOutcomes(["Release MVP", "Write docs"]), "Release MVP\nWrite docs")
})
