import test from "node:test"
import assert from "node:assert/strict"
import { isKanbanWipExceeded, kanbanWipRatio } from "./kanban.ts"

test("unlimited when limit missing or zero", () => {
  assert.equal(isKanbanWipExceeded(99, undefined), false)
  assert.equal(isKanbanWipExceeded(99, 0), false)
  assert.equal(kanbanWipRatio(5, undefined), null)
})

test("exceeded when count above limit", () => {
  assert.equal(isKanbanWipExceeded(3, 3), false)
  assert.equal(isKanbanWipExceeded(4, 3), true)
  assert.equal(kanbanWipRatio(3, 6), 0.5)
})
