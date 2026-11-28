import test from "node:test"
import assert from "node:assert/strict"
import {
  buildTimeDistribution,
  formatMinutes,
  summarizeByKind,
} from "./time-distribution.ts"
import type { Project, Task, TimeSession } from "./types.ts"

const baseSession = (partial: Partial<TimeSession> & { id: string }): TimeSession => ({
  createdAt: "2026-11-27T10:00:00.000Z",
  updatedAt: "2026-11-27T10:00:00.000Z",
  kind: "focus",
  startedAt: "2026-11-27T10:00:00.000Z",
  endedAt: "2026-11-27T10:30:00.000Z",
  durationMinutes: 30,
  ...partial,
})

test("summarizeByKind splits focus break free", () => {
  const sessions = [
    baseSession({ id: "1", kind: "focus", durationMinutes: 50 }),
    baseSession({ id: "2", kind: "break", durationMinutes: 10 }),
    baseSession({ id: "3", kind: "free", durationMinutes: 20 }),
    baseSession({ id: "4", kind: "focus", startedAt: "2026-11-20T10:00:00.000Z", durationMinutes: 99 }),
  ]
  const sum = summarizeByKind(sessions, "2026-11-27", "2026-11-28")
  assert.equal(sum.focus, 50)
  assert.equal(sum.break, 10)
  assert.equal(sum.free, 20)
  assert.equal(sum.total, 80)
})

test("buildTimeDistribution groups by project when linked", () => {
  const projects: Project[] = [
    {
      id: "p1",
      title: "Nexora",
      status: "active",
      priority: "high",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]
  const tasks: Task[] = [
    {
      id: "t1",
      title: "Code",
      status: "in_progress",
      priority: "high",
      projectId: "p1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]
  const sessions = [
    baseSession({ id: "1", taskId: "t1", durationMinutes: 40 }),
    baseSession({ id: "2", kind: "focus", durationMinutes: 20, title: "Reading" }),
  ]
  const buckets = buildTimeDistribution(sessions, {
    from: "2026-11-27",
    to: "2026-11-28",
    tasks,
    projects,
  })
  assert.ok(buckets.some((b) => b.key === "project:p1" && b.minutes === 40))
  assert.ok(buckets.some((b) => b.label === "Reading" && b.minutes === 20))
  const totalPct = buckets.reduce((s, b) => s + b.percent, 0)
  assert.ok(totalPct >= 99 && totalPct <= 101)
})

test("formatMinutes", () => {
  assert.equal(formatMinutes(45), "45 мин")
  assert.equal(formatMinutes(120), "2 ч")
  assert.equal(formatMinutes(90), "1 ч 30 мин")
})
