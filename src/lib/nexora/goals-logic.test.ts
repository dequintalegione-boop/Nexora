import test from "node:test"
import assert from "node:assert/strict"
import {
  appendGoalHistory,
  clampProgress,
  defaultOutcomeForClose,
  groupGoalsByHorizon,
  isGoalOverdue,
  getGoalProgress,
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


test("quantitative goal progress derives from current and target values", () => {
  assert.equal(getGoalProgress(goal({
    id: "q1",
    title: "Read a book",
    measurementType: "quantitative",
    targetValue: 200,
    currentValue: 50,
    progress: 10,
  })), 25)
  assert.equal(getGoalProgress(goal({
    id: "q2",
    title: "Run",
    measurementType: "quantitative",
    targetValue: 10,
    currentValue: 12,
  })), 100)
})

test("qualitative goal progress remains manually controlled", () => {
  assert.equal(getGoalProgress(goal({
    id: "qual",
    title: "Launch",
    measurementType: "qualitative",
    targetValue: 100,
    currentValue: 80,
    progress: 42,
  })), 42)
})

test("default close outcome uses computed quantitative progress", () => {
  assert.equal(defaultOutcomeForClose(goal({
    id: "q3",
    title: "Reach 10 km",
    measurementType: "quantitative",
    targetValue: 10,
    currentValue: 10,
    progress: 0,
  }), "completed", "2026-11-28"), "achieved")
})


test("appendGoalHistory keeps only the newest 100 events", () => {
  const history = Array.from({ length: 100 }, (_, index) => ({
    at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    change: "Событие " + index,
  }))
  const next = appendGoalHistory(history, "2026-05-01T00:00:00.000Z", "Цель завершена")
  assert.equal(next.length, 100)
  assert.equal(next[0]?.change, "Событие 1")
  assert.equal(next[99]?.change, "Цель завершена")
})

test("appendGoalHistory coalesces rapid repeated progress updates", () => {
  const first = appendGoalHistory([], "2026-11-29T10:00:00.000Z", "Изменено: прогресс")
  const second = appendGoalHistory(first, "2026-11-29T10:00:01.000Z", "Изменено: прогресс")
  assert.equal(second.length, 1)
  assert.equal(second[0]?.at, "2026-11-29T10:00:01.000Z")

  const later = appendGoalHistory(second, "2026-11-29T10:00:03.500Z", "Изменено: прогресс")
  assert.equal(later.length, 2)
})


test("appendGoalHistory keeps separate edits outside progress slider coalescing", () => {
  const first = appendGoalHistory([], "2026-11-29T10:00:00.000Z", "Изменено: заметки")
  const second = appendGoalHistory(first, "2026-11-29T10:00:01.000Z", "Изменено: заметки")
  assert.equal(second.length, 2)
})
