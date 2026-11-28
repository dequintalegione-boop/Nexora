import test from "node:test"
import assert from "node:assert/strict"
import { buildDirectionActivity, projectsForDirection } from "./directions-logic.ts"
import type { Direction, Project, Task } from "./types.ts"

const dir = (id: string, title: string, order = 0): Direction => ({
  id,
  title,
  color: "accent",
  order,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
})

const project = (partial: Partial<Project> & { id: string; title: string }): Project => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "active",
  priority: "none",
  ...partial,
})

const task = (partial: Partial<Task> & { id: string; title: string }): Task => ({
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "inbox",
  priority: "none",
  ...partial,
})

test("projectsForDirection filters by directionId", () => {
  const projects = [
    project({ id: "p1", title: "A", directionId: "d1" }),
    project({ id: "p2", title: "B", directionId: "d2" }),
  ]
  assert.equal(projectsForDirection("d1", projects).length, 1)
})

test("buildDirectionActivity counts tasks via project and direct directionId", () => {
  const directions = [dir("d1", "Dev", 0), dir("d2", "Life", 1)]
  const projects = [project({ id: "p1", title: "App", directionId: "d1" })]
  const tasks = [
    task({ id: "t1", title: "Code", projectId: "p1", status: "done" }),
    task({ id: "t2", title: "Review", projectId: "p1", status: "in_progress" }),
    task({ id: "t3", title: "Direct", directionId: "d1", status: "inbox" }),
    task({ id: "t4", title: "Other", directionId: "d2", status: "done" }),
  ]
  const activity = buildDirectionActivity(directions, projects, tasks)
  const dev = activity.find((a) => a.direction.id === "d1")
  assert.ok(dev)
  assert.equal(dev!.projectCount, 1)
  assert.equal(dev!.doneTaskCount, 1)
  assert.equal(dev!.openTaskCount, 2)
  assert.equal(dev!.taskProgress, 33)
})
