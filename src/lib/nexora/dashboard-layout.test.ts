import test from "node:test"
import assert from "node:assert/strict"
import { moveDashboardWidget, normalizeDashboardWidgetOrder } from "./dashboard-layout.ts"

test("normalizes widget order by removing unknown and duplicate IDs and appending new widgets", () => {
  assert.deepEqual(
    normalizeDashboardWidgetOrder(["tasks", "missing", "tasks", "progress"], ["progress", "tasks", "habits"]),
    ["tasks", "progress", "habits"],
  )
})

test("normalizes an empty or missing order to the available widget list", () => {
  assert.deepEqual(normalizeDashboardWidgetOrder([], ["progress", "tasks"]), ["progress", "tasks"])
  assert.deepEqual(normalizeDashboardWidgetOrder(undefined, ["progress"]), ["progress"])
})

test("moves a widget before a later target without mutating the original order", () => {
  const order = ["progress", "tasks", "habits", "projects"]
  assert.deepEqual(moveDashboardWidget(order, "progress", "habits"), ["tasks", "progress", "habits", "projects"])
  assert.deepEqual(order, ["progress", "tasks", "habits", "projects"])
})

test("moves a widget before an earlier target", () => {
  assert.deepEqual(
    moveDashboardWidget(["progress", "tasks", "habits", "projects"], "projects", "tasks"),
    ["progress", "projects", "tasks", "habits"],
  )
})

test("returns a copy unchanged for missing IDs or a self-drop", () => {
  const order = ["progress", "tasks"]
  assert.deepEqual(moveDashboardWidget(order, "missing", "tasks"), order)
  assert.deepEqual(moveDashboardWidget(order, "progress", "progress"), order)
})
