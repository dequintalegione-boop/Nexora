import test from "node:test"
import assert from "node:assert/strict"
import { achievementSummary, evaluateAchievements } from "./achievements.ts"
import type { Habit, Task } from "./types.ts"

const baseTask = (overrides: Partial<Task>): Task => ({
  id: "t1",
  title: "Task",
  status: "inbox",
  priority: "none",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
})

test("evaluates task completion milestones", () => {
  const tasks = Array.from({ length: 12 }, (_, i) =>
    baseTask({ id: `t${i}`, status: "done", completedAt: "2026-11-01T10:00:00.000Z" }),
  )
  const items = evaluateAchievements({
    tasks,
    habits: [],
    habitLogs: [],
    projects: [],
    goals: [],
    sessions: [],
    journalEntryCount: 0,
    today: "2026-11-28",
  })
  const byId = Object.fromEntries(items.map((item) => [item.id, item]))
  assert.equal(byId.first_task_done.unlocked, true)
  assert.equal(byId.tasks_10.unlocked, true)
  assert.equal(byId.tasks_50.unlocked, false)
  assert.equal(byId.tasks_10.progress, 10)
})

test("habit streak uses current and longest series", () => {
  const habit: Habit = {
    id: "h1",
    title: "Бег",
    active: true,
    measurementType: "boolean",
    schedule: { days: [0, 1, 2, 3, 4, 5, 6] },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
  const logs = Array.from({ length: 8 }, (_, i) => ({
    id: `l${i}`,
    habitId: "h1",
    date: `2026-11-${String(21 + i).padStart(2, "0")}`,
    value: true as const,
  }))
  const items = evaluateAchievements({
    tasks: [],
    habits: [habit],
    habitLogs: logs,
    projects: [],
    goals: [],
    sessions: [],
    journalEntryCount: 3,
    today: "2026-11-28",
  })
  const streak7 = items.find((item) => item.id === "habit_streak_7")
  assert.ok(streak7)
  assert.equal(streak7!.unlocked, true)
  assert.ok((streak7!.progress ?? 0) >= 7)
})

test("focus hours and journal thresholds", () => {
  const items = evaluateAchievements({
    tasks: [baseTask({ id: "r1", recurrenceRule: { frequency: "daily", interval: 1 } })],
    habits: [],
    habitLogs: [],
    projects: [{ id: "p1", title: "Ship", status: "completed", createdAt: "", updatedAt: "", directionId: "" } as any],
    goals: [{ id: "g1", title: "Goal", status: "completed", horizon: "weekly", createdAt: "", updatedAt: "" } as any],
    sessions: [
      { id: "s1", kind: "focus", startedAt: "2026-11-01T10:00:00.000Z", durationMinutes: 400, title: "Work" } as any,
    ],
    journalEntryCount: 7,
    today: "2026-11-28",
  })
  const byId = Object.fromEntries(items.map((item) => [item.id, item]))
  assert.equal(byId.focus_hours_10.unlocked, false)
  assert.equal(byId.journal_7_days.unlocked, true)
  assert.equal(byId.recurring_series.unlocked, true)
  assert.equal(byId.project_completed.unlocked, true)
  assert.equal(byId.goal_completed.unlocked, true)
  const summary = achievementSummary(items)
  assert.ok(summary.unlocked >= 4)
  assert.equal(summary.total, items.length)
})
