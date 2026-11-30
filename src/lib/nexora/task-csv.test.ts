import test from "node:test"
import assert from "node:assert/strict"
import { parseTasksCsv, serializeTasksCsv } from "./task-csv.ts"
import type { Task } from "./types.ts"

const sample: Task = {
  id: "recurrence-csv",
  title: "Последний рабочий день месяца",
  status: "planned",
  priority: "none",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  recurrenceRule: {
    frequency: "monthly",
    interval: 1,
    byDay: [1, 2, 3, 4, 5].map((weekday) => ({ weekday })),
    bySetPos: [-1],
  },
}

test("CSV import and export preserve valid BYSETPOS recurrence selectors", () => {
  const csv = serializeTasksCsv([sample])
  const parsed = parseTasksCsv(csv)

  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.tasks.length, 1)
  assert.deepEqual(parsed.tasks[0].recurrenceRule?.bySetPos, [-1])
  assert.deepEqual(parsed.tasks[0].recurrenceRule?.byDay, sample.recurrenceRule?.byDay)
})

test("CSV import rejects invalid BYSETPOS positions and missing BY selectors", () => {
  const invalidPosition = serializeTasksCsv([{
    ...sample,
    recurrenceRule: { ...sample.recurrenceRule!, bySetPos: [0] },
  }])
  const invalidPositionResult = parseTasksCsv(invalidPosition)
  assert.equal(invalidPositionResult.tasks.length, 0)
  assert.match(invalidPositionResult.errors[0]?.message ?? "", /BYSETPOS/i)

  const missingSelector = serializeTasksCsv([{
    ...sample,
    recurrenceRule: { frequency: "monthly", interval: 1, bySetPos: [-1] },
  }])
  const missingSelectorResult = parseTasksCsv(missingSelector)
  assert.equal(missingSelectorResult.tasks.length, 0)
  assert.match(missingSelectorResult.errors[0]?.message ?? "", /BYSETPOS/i)
})
