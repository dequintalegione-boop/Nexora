import test from "node:test"
import assert from "node:assert/strict"
import { filterLiterature, literatureStats } from "./literature-logic.ts"
import type { ReadingItem } from "./types.ts"

const item = (partial: Partial<ReadingItem> & { id: string; title: string }): ReadingItem => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  status: "want",
  ...partial,
})

test("literatureStats counts and averages rating", () => {
  const items = [
    item({ id: "1", title: "A", status: "done", rating: 5 }),
    item({ id: "2", title: "B", status: "reading", rating: 3 }),
    item({ id: "3", title: "C", status: "want" }),
    item({ id: "4", title: "D", status: "done", archived: true }),
  ]
  const stats = literatureStats(items)
  assert.equal(stats.total, 3)
  assert.equal(stats.doneCount, 1)
  assert.equal(stats.byStatus.reading, 1)
  assert.equal(stats.avgRating, 4)
})

test("filterLiterature by status", () => {
  const items = [
    item({ id: "1", title: "A", status: "done" }),
    item({ id: "2", title: "B", status: "want" }),
  ]
  assert.equal(filterLiterature(items, "done").length, 1)
  assert.equal(filterLiterature(items, "all").length, 2)
})
