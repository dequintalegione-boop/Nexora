import test from "node:test"
import assert from "node:assert/strict"
import {
  clampProgress,
  defaultOutcomeForClose,
  groupGoalsByHorizon,
  isGoalOverdue,
} from "./goals-logic.ts"
import type { Goal } from "./types.ts"

const goal = (partial: Partial<Goal> & { id: string; title: string }): Goal => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  horizon: "monthly",
  status: "active",
  progress: 0,
  ...partial,
})

test("isGoalOverdue only for active past target", () => {
  assert.equal(isGoalOverdue(goal({ id: "1", title: "A", targetDate: "2026-11-01" }), "2026-11-28"), true)
  assert.equal(isGoalOverdue(goal({ id: "2", title: "B", targetDate: "2026-12-01" }), "2026-11-28"), false)
  assert.equal(
    isGoalOverdue(goal({ id: "3", title: "C", targetDate: "2026-11-01", status: "completed" }), "2026-11-28"),
    false,
  )
})

test("defaultOutcomeForClose respects progress and overdue", () => {
  assert.equal(defaultOutcomeForClose(goal({ id: "1", title: "A", progress: 100 }), "completed", "2026-11-28"), "achieved")
  assert.equal(defaultOutcomeForClose(goal({ id: "2", title: "B", progress: 40 }), "completed", "2026-11-28"), "partial")
  assert.equal(
    defaultOutcomeForClose(goal({ id: "3", title: "C", progress: 0, targetDate: "2026-10-01" }), "completed", "2026-11-28"),
    "missed",
  )
  assert.equal(defaultOutcomeForClose(goal({ id: "4", title: "D" }), "abandoned", "2026-11-28"), "abandoned")
})

test("groupGoalsByHorizon skips empty", () => {
  const groups = groupGoalsByHorizon([
    goal({ id: "1", title: "A", horizon: "weekly" }),
    goal({ id: "2", title: "B", horizon: "yearly" }),
  ])
  assert.equal(groups.length, 2)
  assert.equal(groups[0]!.horizon, "weekly")
})

test("clampProgress", () => {
  assert.equal(clampProgress(150), 100)
  assert.equal(clampProgress(-5), 0)
})
