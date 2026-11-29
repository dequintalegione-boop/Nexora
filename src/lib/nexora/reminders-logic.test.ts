import test from "node:test"
import assert from "node:assert/strict"
import { buildReminders } from "./reminders-logic.ts"
import type { Goal, Habit, Task } from "./types.ts"

const today = "2026-11-29" // Sunday

test("flags overdue and due tasks", () => {
  const tasks: Task[] = [
    {
      id: "1",
      title: "Late",
      status: "in_progress",
      priority: "high",
      dueDate: "2026-11-20",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "2",
      title: "Today",
      status: "inbox",
      priority: "medium",
      dueDate: today,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]
  const items = buildReminders({
    today,
    tasks,
    habits: [],
    goals: [],
    projects: [],
    hasJournalToday: true,
  })
  assert.ok(items.some((i) => i.kind === "task_overdue"))
  assert.ok(items.some((i) => i.kind === "task_due"))
})

test("weekly review on Sunday when week starts Monday", () => {
  const items = buildReminders({
    today: "2026-11-29",
    tasks: [],
    habits: [],
    goals: [],
    projects: [],
    hasJournalToday: true,
    weekStartsOn: 1,
  })
  assert.ok(items.some((i) => i.kind === "weekly_review"))
})

test("journal empty reminder", () => {
  const items = buildReminders({
    today,
    tasks: [],
    habits: [],
    goals: [],
    projects: [],
    hasJournalToday: false,
  })
  assert.ok(items.some((i) => i.kind === "journal_empty"))
})

test("overdue goal", () => {
  const goals: Goal[] = [
    {
      id: "g1",
      title: "Ship",
      horizon: "monthly",
      status: "active",
      progress: 20,
      targetDate: "2026-11-01",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]
  const items = buildReminders({
    today,
    tasks: [],
    habits: [] as Habit[],
    goals,
    projects: [],
    hasJournalToday: true,
  })
  assert.ok(items.some((i) => i.kind === "goal_review"))
})
