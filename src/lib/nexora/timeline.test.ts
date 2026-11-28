import test from "node:test"
import assert from "node:assert/strict"
import { buildTimeline, groupTimelineByDay, timelineKindLabel } from "./timeline.ts"
import type { Task } from "./types.ts"

test("buildTimeline includes completed tasks and focus sessions", () => {
  const tasks: Task[] = [
    {
      id: "t1",
      title: "Сдать отчёт",
      status: "done",
      priority: "high",
      createdAt: "2026-11-01T10:00:00.000Z",
      updatedAt: "2026-11-02T12:00:00.000Z",
      completedAt: "2026-11-02T12:00:00.000Z",
    },
  ]
  const items = buildTimeline({
    tasks,
    projects: [{ id: "p1", title: "Релиз", status: "completed", createdAt: "2026-10-01", updatedAt: "2026-11-10T09:00:00.000Z" } as any],
    goals: [],
    sessions: [
      { id: "s1", kind: "focus", startedAt: "2026-11-02T08:00:00.000Z", durationMinutes: 50, title: "Глубокая работа" } as any,
    ],
    entries: [],
    habitLogs: [],
  })
  assert.ok(items.some((i) => i.kind === "task.completed" && i.title === "Сдать отчёт"))
  assert.ok(items.some((i) => i.kind === "project.completed"))
  assert.ok(items.some((i) => i.kind === "focus.session" && i.detail === "50 мин"))
  assert.ok(items[0].at >= items[items.length - 1].at)
})

test("groupTimelineByDay and labels", () => {
  const items = buildTimeline({
    tasks: [],
    projects: [],
    goals: [],
    sessions: [],
    entries: [
      { id: "e1", date: "2026-11-28", createdAt: "2026-11-28T20:00:00.000Z", updatedAt: "2026-11-28T20:00:00.000Z", mood: 7 } as any,
    ],
    habitLogs: [
      { id: "l1", habitId: "h1", date: "2026-11-28", value: true, createdAt: "2026-11-28T07:00:00.000Z" } as any,
    ],
    habitTitles: { h1: "Бег" },
  })
  const groups = groupTimelineByDay(items)
  assert.equal(groups[0]?.day, "2026-11-28")
  assert.equal(timelineKindLabel("habit.checkin"), "Привычка")
})
