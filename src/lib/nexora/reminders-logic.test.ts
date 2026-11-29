import test from "node:test"
import assert from "node:assert/strict"
import { appendReminderDeliveryKey, buildReminders, getTaskReminderKind, isReminderKindEnabled, reminderDeliveryKey } from "./reminders-logic.ts"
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


test("reminder category preferences filter only disabled categories", () => {
  const input = {
    today,
    tasks: [{
      id: "due-task",
      title: "Pay invoice",
      status: "in_progress" as const,
      priority: "high" as const,
      dueDate: today,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }],
    habits: [],
    goals: [],
    projects: [],
    hasJournalToday: false,
    weekStartsOn: 1 as const,
  }
  const defaults = buildReminders(input)
  assert.ok(defaults.some((item) => item.kind === "task_due"))
  assert.ok(defaults.some((item) => item.kind === "journal_empty"))

  const filtered = buildReminders({
    ...input,
    enabledKinds: { task_due: false, journal_empty: false },
  })
  assert.equal(filtered.some((item) => item.kind === "task_due"), false)
  assert.equal(filtered.some((item) => item.kind === "journal_empty"), false)
  assert.ok(filtered.some((item) => item.kind === "weekly_review"))
})

test("reminder delivery keys are date-scoped", () => {
  assert.equal(reminderDeliveryKey("2026-11-29T12:00:00", "journal:today"), "2026-11-29:journal:today")
  assert.notEqual(reminderDeliveryKey("2026-11-29", "journal:today"), reminderDeliveryKey("2026-11-30", "journal:today"))
})

test("delivery ledger is bounded, duplicate-free and keeps newest delivery", () => {
  assert.deepEqual(appendReminderDeliveryKey(["a", "b"], "b"), ["a", "b"])
  assert.deepEqual(appendReminderDeliveryKey(["a", "b"], "c", 2), ["b", "c"])
  assert.deepEqual(appendReminderDeliveryKey(undefined, "a"), ["a"])
})


test("explicit task reminders use the same due and overdue category preferences", () => {
  const dueTask: Task = {
    id: "due",
    title: "Due today",
    status: "in_progress",
    priority: "medium",
    dueDate: today,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
  const overdueTask: Task = { ...dueTask, id: "late", dueDate: "2026-11-20" }

  assert.equal(getTaskReminderKind(dueTask, today), "task_due")
  assert.equal(getTaskReminderKind(overdueTask, today), "task_overdue")
  assert.equal(isReminderKindEnabled({ task_due: false }, getTaskReminderKind(dueTask, today)), false)
  assert.equal(isReminderKindEnabled({ task_overdue: true }, getTaskReminderKind(overdueTask, today)), true)
  assert.equal(isReminderKindEnabled(undefined, "habit_today"), true)
})
