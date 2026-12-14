import { expandTaskOccurrences } from "./recurrence.ts"
import { addDays, dateTimeLocalDateKey } from "./dates.ts"
import { isDoneStatus, isOpenStatus } from "./copy.ts"
import type { Persisted, Settings, Task, TimeSession } from "./types"

export function plannedMinutes(task: Task) {
  const estimate = task.estimatedMinutes ?? task.estimateMinutes
  if (estimate && Number.isFinite(estimate) && estimate > 0) return estimate
  if (task.startAt && task.endAt && !task.allDay) {
    const duration = Math.round((Date.parse(task.endAt) - Date.parse(task.startAt)) / 60000)
    if (duration > 0) return duration
  }
  return undefined
}

export function focusCandidate(task: Task, settings: Settings) {
  return !task.archived && !task.deletedAt && isOpenStatus(task.status, settings)
}

export function fitsBudget(task: Task, minutes?: number) {
  return minutes === undefined || (plannedMinutes(task) ?? Infinity) <= minutes
}

export function weekLoad(tasks: Task[], today: string, settings: Settings) {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(today, i),
    minutes: 0,
    count: 0,
    unknown: 0,
  }))
  const virtual = expandTaskOccurrences(tasks, today, addDays(today, 6))
    .filter((o) => o.isVirtual)
    .map((o) => o.task)
  for (const task of [...tasks, ...virtual]) {
    if (!focusCandidate(task, settings)) continue
    const date = task.scheduledDate || dateTimeLocalDateKey(task.startAt, task.timezone) || task.dueDate
    const day = days.find((d) => d.date === date)
    if (!day) continue
    day.count++
    const minutes = plannedMinutes(task)
    if (!minutes) day.unknown++
    else day.minutes += minutes
  }
  return days
}

type Source = Pick<Persisted, "directions" | "tasks" | "projects" | "goals" | "sessions" | "settings">

export function activityPeriods(today: string, period: 7 | 30 | 90) {
  return {
    first: addDays(today, 1 - period),
    last: today,
    previousFirst: addDays(today, 1 - period * 2),
    previousLast: addDays(today, -period),
  }
}

export function developmentMap(data: Source, today: string, period: 7 | 30 | 90) {
  const { first, previousFirst } = activityPeriods(today, period)
  const projects = new Map(data.projects.map((p) => [p.id, p.directionId]))
  const rows = data.directions.map((direction) => ({
    direction,
    minutes: 0,
    previousMinutes: 0,
    previousTasks: 0,
    tasks: [] as Task[],
    sessions: [] as TimeSession[],
    goals: [] as Source["goals"],
  }))
  const byId = new Map(rows.map((row) => [row.direction.id, row]))
  // Attribute each item once, preferring explicit links over the first linked project.
  const resolve = (direct?: string, ids: (string | undefined)[] = []) => {
    if (direct && byId.has(direct)) return byId.get(direct)
    for (const id of ids) {
      const direction = id && projects.get(id)
      if (direction && byId.has(direction)) return byId.get(direction)
    }
  }
  const taskRows = new Map<string, (typeof rows)[number]>()
  for (const task of data.tasks) {
    if (taskRows.has(task.id)) continue
    const row = resolve(task.directionId, [task.projectId, ...(task.projectIds ?? [])])
    if (!row) continue
    taskRows.set(task.id, row)
    if (task.deletedAt || !isDoneStatus(task.status, data.settings)) continue
    const day = dateTimeLocalDateKey(task.completedAt)
    if (!day || day < previousFirst || day > today) continue
    if (day < first) row.previousTasks++
    else row.tasks.push(task)
  }
  for (const session of data.sessions) {
    const day = dateTimeLocalDateKey(session.startedAt)
    if (
      session.kind === "break" ||
      !day ||
      day < previousFirst ||
      day > today ||
      !Number.isFinite(session.durationMinutes) ||
      session.durationMinutes <= 0
    )
      continue
    const row =
      resolve(undefined, [session.projectId]) ?? (session.taskId ? taskRows.get(session.taskId) : undefined)
    if (!row) continue
    if (day < first) {
      row.previousMinutes += session.durationMinutes
      continue
    }
    row.minutes += session.durationMinutes
    row.sessions.push(session)
  }
  for (const goal of data.goals) {
    if (!goal.archived && goal.status !== "abandoned")
      resolve(goal.directionId, goal.projectIds)?.goals.push(goal)
  }
  return rows.sort((a, b) => a.direction.order - b.direction.order)
}

export type RadarOptions = NonNullable<Settings["activityRadar"]>
export const defaultRadar: RadarOptions = { period: 7, mode: "time", hiddenIds: [] }

export function radarRows(data: Source, today: string, options: RadarOptions) {
  const hidden = new Set(options.hiddenIds)
  return developmentMap(data, today, options.period)
    .filter((row) => !hidden.has(row.direction.id))
    .map((row) => ({
      ...row,
      value: options.mode === "tasks" ? row.tasks.length : row.minutes,
      previous: options.mode === "tasks" ? row.previousTasks : row.previousMinutes,
    }))
}
