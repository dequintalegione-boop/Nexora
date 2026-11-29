import test from "node:test"
import assert from "node:assert/strict"
import { serializeTasksCsv, TASK_CSV_COLUMN_PRESETS } from "./task-csv.ts"
import type { Task } from "./types.ts"

const sample: Task = {
  id: "t1",
  title: "Hello",
  status: "todo",
  priority: "none",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

test("full export includes priority header", () => {
  const csv = serializeTasksCsv([sample])
  assert.match(csv, /priority/)
  assert.match(csv, /Hello/)
})

test("optional columns subset", () => {
  const csv = serializeTasksCsv([sample], { columns: ["title", "status"] })
  assert.match(csv, /title/)
  assert.match(csv, /status/)
  assert.match(csv, /Hello/)
  // priority not requested
  const header = csv.split(/\r?\n/)[0] ?? ""
  assert.equal(header.includes("priority"), false)
})

test("essential preset is smaller than full", () => {
  assert.ok(TASK_CSV_COLUMN_PRESETS.essential.length < TASK_CSV_COLUMN_PRESETS.full.length)
})
