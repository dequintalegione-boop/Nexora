import test from "node:test"
import assert from "node:assert/strict"
import {
  DEFAULT_NEXT_ACTION_WEIGHTS,
  pickNextAction,
  rankNextActions,
  scoreTaskForNextAction,
} from "./next-action.ts"
import type { Project, Task } from "./types.ts"

function task(partial: Partial<Task> & { id: string; title: string }): Task {
  const now = "2026-11-20T10:00:00.000Z"
  return {
    createdAt: now,
    updatedAt: now,
    status: "inbox",
    priority: "none",
    ...partial,
  }
}

const today = "2026-11-28"

test("prefers overdue critical over later medium", () => {
  const tasks = [
    task({ id: "a", title: "Medium later", priority: "medium", dueDate: "2026-12-05" }),
    task({ id: "b", title: "Critical overdue", priority: "critical", dueDate: "2026-11-20" }),
  ]
  const pick = pickNextAction(tasks, today)
  assert.equal(pick?.task.id, "b")
  assert.ok(pick?.reasons.some((r) => r.includes("прошёл") || r.includes("приоритет")))
})

test("respects skip list and returns next ranked", () => {
  const tasks = [
    task({ id: "1", title: "First", priority: "critical", dueDate: today }),
    task({ id: "2", title: "Second", priority: "high", dueDate: today }),
  ]
  const first = pickNextAction(tasks, today)
  assert.equal(first?.task.id, "1")
  const second = pickNextAction(tasks, today, { skip: ["1"] })
  assert.equal(second?.task.id, "2")
})

test("skips blocked and waiting tasks", () => {
  const tasks = [
    task({ id: "dep", title: "Dependency", status: "inbox", priority: "low" }),
    task({
      id: "blocked",
      title: "Blocked",
      priority: "critical",
      dependsOn: ["dep"],
      dueDate: today,
    }),
    task({ id: "waiting", title: "Waiting", status: "waiting", priority: "critical", dueDate: today }),
    task({ id: "ok", title: "Ok", priority: "medium", dueDate: today }),
  ]
  const pick = pickNextAction(tasks, today)
  assert.equal(pick?.task.id, "ok")
})

test("time-box boosts tasks that fit", () => {
  const tasks = [
    task({ id: "long", title: "Long", priority: "medium", estimatedMinutes: 90, dueDate: today }),
    task({ id: "short", title: "Short", priority: "medium", estimatedMinutes: 20, dueDate: today }),
  ]
  const pick = pickNextAction(tasks, today, { minutes: 30 })
  assert.equal(pick?.task.id, "short")
  assert.ok(pick?.reasons.some((r) => r.includes("30")))
})

test("low energy prefers short estimates", () => {
  const tasks = [
    task({ id: "marathon", title: "Marathon", priority: "medium", estimatedMinutes: 120 }),
    task({ id: "quick", title: "Quick", priority: "medium", estimatedMinutes: 15 }),
  ]
  const pick = pickNextAction(tasks, today, { energy: 3 })
  assert.equal(pick?.task.id, "quick")
})

test("stale project boost", () => {
  const projects: Project[] = [
    {
      id: "p1",
      title: "Stale",
      status: "active",
      priority: "none",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    },
  ]
  const tasks = [
    task({ id: "fresh", title: "Fresh", priority: "medium", projectId: "other" }),
    task({ id: "stale", title: "In stale project", priority: "medium", projectId: "p1" }),
  ]
  const pick = pickNextAction(tasks, today, { projects })
  assert.equal(pick?.task.id, "stale")
  assert.ok(pick?.reasons.some((r) => r.includes("проект")))
})

test("rankNextActions returns ordered list with scores", () => {
  const tasks = [
    task({ id: "low", title: "Low", priority: "low" }),
    task({ id: "high", title: "High", priority: "high", dueDate: today }),
    task({ id: "mid", title: "Mid", priority: "medium", dueDate: today }),
  ]
  const ranked = rankNextActions(tasks, today, { limit: 3 })
  assert.equal(ranked.length, 3)
  assert.ok(ranked[0]!.score >= ranked[1]!.score)
  assert.ok(ranked[1]!.score >= ranked[2]!.score)
  assert.equal(ranked[0]!.task.id, "high")
})

test("score breakdown is non-empty for prioritized task", () => {
  const t = task({ id: "x", title: "X", priority: "high", dueDate: today, status: "in_progress" })
  const scored = scoreTaskForNextAction(t, today)
  assert.ok(scored.breakdown.length >= 2)
  assert.ok(scored.score > DEFAULT_NEXT_ACTION_WEIGHTS.priorityHigh)
})

test("done and cancelled never suggested", () => {
  const tasks = [
    task({ id: "d", title: "Done", status: "done", priority: "critical" }),
    task({ id: "c", title: "Cancelled", status: "cancelled", priority: "critical" }),
  ]
  assert.equal(pickNextAction(tasks, today), null)
})
