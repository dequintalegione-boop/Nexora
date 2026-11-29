import test from "node:test"
import assert from "node:assert/strict"
import { projectProgress } from "./project-progress.ts"
import type { Project, Task } from "./types.ts"

const project = (id: string, progress?: number): Project => ({
  id,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  title: id,
  status: "active",
  priority: "medium",
  progress,
})

const task = (partial: Partial<Task> & { id: string; title: string }): Task => ({
  id: partial.id,
  title: partial.title,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "inbox",
  priority: "none",
  ...partial,
})

test("project progress includes tasks linked through projectIds", () => {
  const tasks = [
    task({ id: "shared-done", title: "Shared done", projectIds: ["p1", "p2"], status: "done" }),
    task({ id: "primary-open", title: "Primary open", projectId: "p1", status: "in_progress" }),
    task({ id: "archived", title: "Archived", projectId: "p1", archived: true, status: "done" }),
    task({ id: "deleted", title: "Deleted", projectId: "p1", deletedAt: "2026-02-01T00:00:00.000Z", status: "done" }),
    task({ id: "cancelled", title: "Cancelled", projectId: "p1", status: "cancelled" }),
  ]

  assert.equal(projectProgress(project("p1"), tasks), 50)
  assert.equal(projectProgress(project("p2"), tasks), 100)
})

test("manual project progress overrides task-derived progress", () => {
  const tasks = [
    task({ id: "open", title: "Open", projectId: "p1", status: "in_progress" }),
  ]
  assert.equal(projectProgress(project("p1", 72), tasks), 72)
})
