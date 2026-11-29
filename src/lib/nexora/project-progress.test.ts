import test from "node:test"
import assert from "node:assert/strict"
import {
  DEFAULT_PROJECT_PROGRESS_WEIGHTS,
  getProjectProgressMode,
  projectProgress,
} from "./project-progress.ts"
import type { Project, Task } from "./types.ts"

const project = (
  id: string,
  progress?: number,
  extra: Partial<Project> = {},
): Project => ({
  id,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  title: id,
  status: "active",
  priority: "medium",
  progress,
  ...extra,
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

test("legacy projects preserve manual override and task-derived defaults", () => {
  const tasks = [
    task({ id: "open", title: "Open", projectId: "p1", status: "in_progress" }),
  ]
  assert.equal(getProjectProgressMode(project("p1", 72)), "manual")
  assert.equal(getProjectProgressMode(project("p1")), "tasks")
  assert.equal(projectProgress(project("p1", 72), tasks), 72)
  assert.equal(projectProgress(project("p1"), tasks), 0)
})

test("task progress includes projectIds and ignores archived, deleted and cancelled tasks", () => {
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

test("manual progress mode clamps the explicit value", () => {
  assert.equal(projectProgress(project("p1", 72, { progressMode: "manual" }), []), 72)
  assert.equal(projectProgress(project("p1", 120, { progressMode: "manual" }), []), 100)
  assert.equal(projectProgress(project("p1", -10, { progressMode: "manual" }), []), 0)
})

test("stage progress derives from completed milestones", () => {
  const p = project("p1", undefined, {
    progressMode: "stages",
    stages: [
      { id: "a", title: "A", completed: true },
      { id: "b", title: "B", completed: false },
      { id: "c", title: "C", completed: true },
    ],
  })
  assert.equal(projectProgress(p, []), 67)
})

test("combined progress uses weighted task, stage and manual sources", () => {
  const p = project("p1", 50, {
    progressMode: "combined",
    progressWeights: { tasks: 50, stages: 30, manual: 20 },
    stages: [
      { id: "a", title: "A", completed: true },
      { id: "b", title: "B", completed: false },
    ],
  })
  const tasks = [
    task({ id: "done", title: "Done", projectId: "p1", status: "done" }),
    task({ id: "open", title: "Open", projectId: "p1", status: "in_progress" }),
  ]
  // (50 * 50 + 50 * 30 + 50 * 20) / 100
  assert.equal(projectProgress(p, tasks), 50)
})

test("combined progress renormalizes weights when some sources are unavailable", () => {
  const p = project("p1", undefined, {
    progressMode: "combined",
    stages: [
      { id: "a", title: "A", completed: true },
      { id: "b", title: "B", completed: true },
    ],
  })
  // No linked tasks or manual value: stage progress is the only available source.
  assert.equal(projectProgress(p, []), 100)
})

test("combined progress can exclude a source with zero weight", () => {
  const p = project("p1", 0, {
    progressMode: "combined",
    progressWeights: { tasks: 0, stages: 0, manual: 100 },
  })
  const tasks = [task({ id: "done", title: "Done", projectId: "p1", status: "done" })]
  assert.equal(projectProgress(p, tasks), 0)
})

test("combined progress returns zero when no weighted sources are available", () => {
  const p = project("p1", undefined, {
    progressMode: "combined",
    progressWeights: { tasks: 0, stages: 0, manual: 0 },
  })
  assert.equal(projectProgress(p, []), 0)
})

test("combined progress uses the exported default weight split", () => {
  assert.deepEqual(DEFAULT_PROJECT_PROGRESS_WEIGHTS, { tasks: 50, stages: 30, manual: 20 })
})

test("project progress respects the custom task status catalog", () => {
  const p = project("p1")
  const tasks = [
    task({ id: "done-custom", title: "Custom done", projectId: "p1", status: "reviewed" }),
    task({ id: "open", title: "Open", projectId: "p1", status: "in_progress" }),
    task({ id: "cancel-custom", title: "Custom cancelled", projectId: "p1", status: "wont_do" }),
  ]
  assert.equal(
    projectProgress(p, tasks, {
      isDoneStatus: (status) => status === "reviewed",
      isCancelledStatus: (status) => status === "wont_do",
    }),
    50,
  )
})
