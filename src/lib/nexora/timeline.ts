import { dateTimeLocalDateKey } from "./dates.ts"
import type { DailyEntry, Goal, HabitLog, Project, Task, TimeSession } from "./types"

export type TimelineKind =
  | "task.completed"
  | "project.completed"
  | "goal.completed"
  | "focus.session"
  | "journal.entry"
  | "habit.checkin"
  | "note"

export type TimelineItem = {
  id: string
  kind: TimelineKind
  at: string
  title: string
  detail?: string
  entityType?: string
  entityId?: string
}

export type TimelineInput = {
  tasks: Task[]
  projects: Project[]
  goals: Goal[]
  sessions: TimeSession[]
  entries: DailyEntry[]
  habitLogs: HabitLog[]
  habitTitles?: Record<string, string>
  /** Optional manual notes stored in UI profile. */
  notes?: Array<{ id: string; at: string; title: string; detail?: string }>
  /** Inclusive range filter (ISO date or datetime). */
  from?: string
  to?: string
  limit?: number
}

function isInRange(at: string, from?: string, to?: string): boolean {
  const day = dateTimeLocalDateKey(at)
  const timestamp = Date.parse(at)
  const isDateOnly = (value: string) => /^\\d{4}-\\d{2}-\\d{2}$/.test(value)

  if (from) {
    if (isDateOnly(from)) {
      if (!day || day < from) return false
    } else {
      const lowerBound = Date.parse(from)
      if (!Number.isFinite(timestamp) || !Number.isFinite(lowerBound) || timestamp < lowerBound) return false
    }
  }

  if (to) {
    if (isDateOnly(to)) {
      if (!day || day > to) return false
    } else {
      const upperBound = Date.parse(to)
      if (!Number.isFinite(timestamp) || !Number.isFinite(upperBound) || timestamp > upperBound) return false
    }
  }

  return true
}

function taskDoneAt(task: Task): string | null {
  if (task.deletedAt) return null
  if (task.completedAt) return task.completedAt
  if (task.status === "done") return task.updatedAt || task.createdAt
  return null
}

/**
 * Builds a personal timeline from existing domain data.
 * Transparent: every item maps to a concrete record (task, project, session, entry…).
 */
export function buildTimeline(input: TimelineInput): TimelineItem[] {
  const items: TimelineItem[] = []

  for (const task of input.tasks) {
    const at = taskDoneAt(task)
    if (!at) continue
    items.push({
      id: `task-done-${task.id}`,
      kind: "task.completed",
      at,
      title: task.title,
      detail: "Задача завершена",
      entityType: "task",
      entityId: task.id,
    })
  }

  for (const project of input.projects) {
    if (project.status !== "completed") continue
    const at = project.updatedAt || project.createdAt
    items.push({
      id: `project-done-${project.id}`,
      kind: "project.completed",
      at,
      title: project.title,
      detail: "Проект завершён",
      entityType: "project",
      entityId: project.id,
    })
  }

  for (const goal of input.goals) {
    if (goal.status !== "completed") continue
    const at = goal.updatedAt || goal.createdAt
    items.push({
      id: `goal-done-${goal.id}`,
      kind: "goal.completed",
      at,
      title: goal.title,
      detail: "Цель достигнута",
      entityType: "goal",
      entityId: goal.id,
    })
  }

  for (const session of input.sessions) {
    if (session.kind !== "focus") continue
    const minutes = Number.isFinite(session.durationMinutes) ? session.durationMinutes : 0
    if (minutes <= 0) continue
    items.push({
      id: `session-${session.id}`,
      kind: "focus.session",
      at: session.startedAt,
      title: session.title?.trim() || "Фокус-сессия",
      detail: `${minutes} мин`,
      entityType: "time_session",
      entityId: session.id,
    })
  }

  for (const entry of input.entries) {
    const at = entry.updatedAt || entry.createdAt || `${entry.date}T12:00:00.000Z`
    const bits: string[] = []
    if (entry.mood != null) bits.push(`настроение ${entry.mood}`)
    if (entry.energy != null) bits.push(`энергия ${entry.energy}`)
    if (entry.wins?.trim()) bits.push("есть победы")
    items.push({
      id: `journal-${entry.id}`,
      kind: "journal.entry",
      at,
      title: `Дневник · ${entry.date}`,
      detail: bits.length ? bits.join(" · ") : entry.notes?.slice(0, 80) || "Запись",
      entityType: "daily_entry",
      entityId: entry.id,
    })
  }

  for (const log of input.habitLogs) {
    if (log.skipped) continue
    const done = log.value === true || (typeof log.value === "number" && log.value > 0)
    if (!done) continue
    const title = input.habitTitles?.[log.habitId] || "Привычка"
    items.push({
      id: `habit-${log.id}`,
      kind: "habit.checkin",
      at: log.createdAt || `${log.date}T12:00:00.000Z`,
      title,
      detail: `Отмечено · ${log.date}`,
      entityType: "habit_log",
      entityId: log.id,
    })
  }

  for (const note of input.notes ?? []) {
    items.push({
      id: `note-${note.id}`,
      kind: "note",
      at: note.at,
      title: note.title,
      detail: note.detail,
      entityType: "timeline_note",
      entityId: note.id,
    })
  }

  const filtered = items.filter((item) => isInRange(item.at, input.from, input.to))
  filtered.sort((a, b) => {
    const aTimestamp = Date.parse(a.at)
    const bTimestamp = Date.parse(b.at)
    if (Number.isFinite(aTimestamp) && Number.isFinite(bTimestamp) && aTimestamp !== bTimestamp) {
      return bTimestamp - aTimestamp
    }
    return b.at.localeCompare(a.at) || a.id.localeCompare(b.id)
  })
  if (input.limit && input.limit > 0) return filtered.slice(0, input.limit)
  return filtered
}

export function timelineKindLabel(kind: TimelineKind): string {
  switch (kind) {
    case "task.completed":
      return "Задача"
    case "project.completed":
      return "Проект"
    case "goal.completed":
      return "Цель"
    case "focus.session":
      return "Фокус"
    case "journal.entry":
      return "Дневник"
    case "habit.checkin":
      return "Привычка"
    case "note":
      return "Заметка"
    default:
      return kind
  }
}

export function groupTimelineByDay(items: TimelineItem[]): Array<{ day: string; items: TimelineItem[] }> {
  const map = new Map<string, TimelineItem[]>()
  for (const item of items) {
    const day = dateTimeLocalDateKey(item.at) ?? item.at.slice(0, 10)
    const list = map.get(day) ?? []
    list.push(item)
    map.set(day, list)
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, dayItems]) => ({ day, items: dayItems }))
}
