import test from "node:test"
import assert from "node:assert/strict"
import {
  buildHabitHeatmap,
  computeHabitHistoryStats,
  currentStreak,
  heatLevel,
  longestStreak,
} from "./habit-history.ts"
import type { Habit, HabitLog } from "./types.ts"

const today = "2026-11-28"

const habit: Habit = {
  id: "h1",
  title: "Бег",
  measurementType: "boolean",
  schedule: { days: [1, 2, 3, 4, 5] }, // Mon–Fri
  active: true,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
}

function log(date: string, value: boolean | number = true, skipped = false): HabitLog {
  return {
    id: `log-${date}`,
    habitId: "h1",
    date,
    value,
    skipped,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  }
}

test("heatmap marks done and off days", () => {
  const logs = [log("2026-11-27"), log("2026-11-26")]
  const cells = buildHabitHeatmap(habit, logs, today, 7)
  assert.equal(cells.length, 7)
  const byDate = Object.fromEntries(cells.map((c) => [c.date, c]))
  assert.equal(byDate["2026-11-27"]?.status, "done")
  // 2026-11-28 is Saturday — off schedule
  assert.equal(byDate["2026-11-28"]?.status, "off")
})

test("stats regularity and skips", () => {
  const logs = [
    log("2026-11-27"),
    log("2026-11-26"),
    log("2026-11-25", true, true), // skip Tue
  ]
  const stats = computeHabitHistoryStats(habit, logs, "2026-11-27", 5)
  assert.ok(stats.due >= 3)
  assert.equal(stats.done, 2)
  assert.equal(stats.skipped, 1)
  assert.ok(stats.regularity >= 0 && stats.regularity <= 100)
})

test("current and longest streak", () => {
  const logs = [log("2026-11-27"), log("2026-11-26"), log("2026-11-25"), log("2026-11-20")]
  // Fri 27, Thu 26, Wed 25 consecutive scheduled
  assert.ok(currentStreak(habit, logs, "2026-11-27") >= 3)
  assert.ok(longestStreak(habit, logs) >= 3)
})

test("heatLevel maps intensity", () => {
  assert.equal(heatLevel(1, "done"), 4)
  assert.equal(heatLevel(0, "missed"), 0)
  assert.equal(heatLevel(0.4, "partial"), 1)
})
