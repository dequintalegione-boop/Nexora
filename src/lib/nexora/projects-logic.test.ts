import test from "node:test"
import assert from "node:assert/strict"
import {
  isStaleProject,
  listProjectsNeedingAttention,
  getProjectDescendantIds,
  canSetProjectParent,
  appendProjectHistory,
  openTasksForProject,
  projectIdleDays,
} from "./projects-logic.ts"
import type { Project, Task } from "./types.ts"

const today = "2026-11-28"

function project(partial: Partial<Project> & { id: string; title: string }): Project {
  return {
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
    status: "active",
    priority: "none",
    ...partial,
  }
}

function task(partial: Partial<Task> & { id: string; title: string }): Task {
  return {
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    status: "inbox",
    priority: "none",
    ...partial,
  }
}

test("isStaleProject after 14 days without update", () => {
  const p = project({
    id: "p1",
    title: "Old",
    updatedAt: "2026-11-01T00:00:00.000Z",
  })
  assert.equal(isStaleProject(p, today), true)
  assert.equal(isStaleProject(p, today, 60), false)
})

test("on_hold and completed are not stale", () => {
  assert.equal(
    isStaleProject(project({ id: "h", title: "H", status: "on_hold", updatedAt: "2026-10-01T00:00:00.000Z" }), today),
    false,
  )
  assert.equal(
    isStaleProject(project({ id: "c", title: "C", status: "completed", updatedAt: "2026-10-01T00:00:00.000Z" }), today),
    false,
  )
})

test("listProjectsNeedingAttention groups kinds", () => {
  const projects = [
    project({ id: "stale", title: "Stale", updatedAt: "2026-11-01T00:00:00.000Z" }),
    project({ id: "hold", title: "Hold", status: "on_hold" }),
    project({ id: "empty", title: "Empty", updatedAt: "2026-11-25T00:00:00.000Z" }),
    project({ id: "busy", title: "Busy", updatedAt: "2026-11-25T00:00:00.000Z" }),
    project({ id: "done", title: "Done", status: "completed" }),
  ]
  const tasks = [
    task({ id: "t1", title: "Work", projectId: "busy", status: "in_progress" }),
    task({ id: "t2", title: "Done only", projectId: "empty", status: "done" }),
  ]
  const list = listProjectsNeedingAttention(projects, tasks, today)
  const kinds = Object.fromEntries(list.map((item) => [item.project.id, item.kind]))
  assert.equal(kinds.stale, "stale")
  assert.equal(kinds.hold, "on_hold")
  assert.equal(kinds.empty, "no_open_tasks")
  assert.equal(kinds.busy, undefined)
  assert.equal(kinds.done, undefined)
})

test("openTasksForProject respects projectIds array", () => {
  const tasks = [
    task({ id: "a", title: "A", projectIds: ["p1", "p2"], status: "inbox" }),
    task({ id: "b", title: "B", projectId: "p1", status: "done" }),
  ]
  assert.equal(openTasksForProject("p1", tasks).length, 1)
  assert.equal(openTasksForProject("p2", tasks).length, 1)
})

test("projectIdleDays non-negative", () => {
  const p = project({ id: "x", title: "X", updatedAt: "2026-11-20T00:00:00.000Z" })
  assert.ok(projectIdleDays(p, today) >= 0)
})


test("project hierarchy returns descendants and rejects cycles", () => {
  const projects = [
    project({ id: "root", title: "Root" }),
    project({ id: "child", title: "Child", parentProjectId: "root" }),
    project({ id: "grandchild", title: "Grandchild", parentProjectId: "child" }),
    project({ id: "other", title: "Other" }),
  ]

  assert.deepEqual([...getProjectDescendantIds(projects, "root")].sort(), ["child", "grandchild"])
  assert.equal(canSetProjectParent(projects, "root", "other"), true)
  assert.equal(canSetProjectParent(projects, "root", "child"), false)
  assert.equal(canSetProjectParent(projects, "root", "root"), false)
  assert.equal(canSetProjectParent(projects, "root", "missing"), false)
  assert.equal(canSetProjectParent(projects, "other", "root"), true)
})


test("existing archived parent remains valid when unchanged", () => {
  const projects = [
    project({ id: "parent", title: "Archived parent", archived: true }),
    project({ id: "child", title: "Child", parentProjectId: "parent" }),
  ]
  assert.equal(canSetProjectParent(projects, "child", "parent"), true)
  assert.equal(canSetProjectParent(projects, "child", "other"), false)
})

test("project history append is bounded and keeps newest events", () => {
  const initial = Array.from({ length: 3 }, (_, index) => ({
    at: `2026-01-0${index + 1}T00:00:00.000Z`,
    change: `event-${index + 1}`,
  }))
  const next = appendProjectHistory(initial, "2026-01-04T00:00:00.000Z", "event-4", 3)
  assert.deepEqual(next.map((item) => item.change), ["event-2", "event-3", "event-4"])
})
