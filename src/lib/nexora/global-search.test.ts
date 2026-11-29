import test from "node:test"
import assert from "node:assert/strict"
import { globalSearch } from "./global-search.ts"
import type { Goal, Project, Task } from "./types.ts"

const task = (partial: Partial<Task> & { id: string; title: string }): Task => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "inbox",
  priority: "none",
  ...partial,
})

test("empty query returns empty", () => {
  assert.equal(globalSearch("", { tasks: [task({ id: "1", title: "Foo" })] }).length, 0)
})

test("finds tasks by title substring", () => {
  const hits = globalSearch("nex", {
    tasks: [
      task({ id: "1", title: "Nexora roadmap" }),
      task({ id: "2", title: "Other", archived: true }),
    ],
  })
  assert.ok(hits.some((h) => h.id === "1" && h.kind === "task"))
  assert.ok(!hits.some((h) => h.id === "2"))
})

test("ranks exact match higher", () => {
  const hits = globalSearch("goal", {
    goals: [
      {
        id: "g1",
        title: "goal",
        horizon: "monthly",
        status: "active",
        progress: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      } satisfies Goal,
      {
        id: "g2",
        title: "My goal plan",
        horizon: "yearly",
        status: "active",
        progress: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      } satisfies Goal,
    ],
  })
  assert.equal(hits[0]?.id, "g1")
})

test("searches projects and literature fields", () => {
  const hits = globalSearch("clean", {
    projects: [
      {
        id: "p1",
        title: "Home",
        description: "Deep clean kitchen",
        status: "active",
        priority: "low",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      } satisfies Project,
    ],
    literature: [
      {
        id: "b1",
        title: "Atomic Habits",
        author: "Clear",
        status: "reading",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  })
  assert.ok(hits.some((h) => h.kind === "project"))
  assert.ok(hits.some((h) => h.kind === "literature"))
})


test("searches project next step and notes", () => {
  const hits = globalSearch("release checklist", {
    projects: [
      {
        id: "project-notes",
        title: "Website relaunch",
        status: "active",
        priority: "medium",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextStep: "Review release checklist",
        notes: "Coordinate the release with the team",
      },
    ],
  })
  assert.ok(hits.some((hit) => hit.id === "project-notes" && hit.kind === "project"))
})


test("searches project stages and goal milestones", () => {
  const hits = globalSearch("accessibility review", {
    projects: [
      {
        id: "p-stage",
        title: "Website relaunch",
        status: "active",
        priority: "medium",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        stages: [{ id: "stage-1", title: "Accessibility review", completed: false }],
      },
    ],
    goals: [
      {
        id: "g-milestone",
        title: "Improve product quality",
        horizon: "quarterly",
        status: "active",
        progress: 10,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        milestones: [{ id: "milestone-1", title: "Accessibility review", completed: false }],
      },
    ],
  })
  assert.ok(hits.some((hit) => hit.id === "p-stage" && hit.kind === "project"))
  assert.ok(hits.some((hit) => hit.id === "g-milestone" && hit.kind === "goal"))
})
