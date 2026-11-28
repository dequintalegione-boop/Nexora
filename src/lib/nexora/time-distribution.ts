/**
 * Time distribution analysis (PRODUCT_SPECIFICATION §15.3).
 * Buckets actual TimeSession minutes by kind, project, direction, or free label.
 */
import type { Direction, Project, Task, TimeSession } from "./types"

export type TimeBucketKey =
  | "kind:focus"
  | "kind:break"
  | "kind:free"
  | `project:${string}`
  | `direction:${string}`
  | `label:${string}`
  | "unassigned"

export type TimeBucket = {
  key: TimeBucketKey
  /** Display label (RU). */
  label: string
  minutes: number
  sessions: number
  /** Share of total minutes 0..100. */
  percent: number
}

export type TimeDistributionOptions = {
  /** Inclusive range [from, to] on session startedAt date (YYYY-MM-DD). */
  from: string
  to: string
  /** Group by project when task is linked; otherwise by session kind. Default true. */
  preferProject?: boolean
  /** Also roll up by direction when project has directionId. Default false. */
  byDirection?: boolean
  tasks?: Task[]
  projects?: Project[]
  directions?: Direction[]
}

function sessionDate(session: TimeSession): string {
  return (session.startedAt || session.createdAt || "").slice(0, 10)
}

function inRange(date: string, from: string, to: string): boolean {
  return Boolean(date) && date >= from && date <= to
}

function taskForSession(session: TimeSession, tasks: Task[]): Task | undefined {
  if (!session.taskId) return undefined
  return tasks.find((t) => t.id === session.taskId)
}

function projectForTask(task: Task | undefined, projects: Project[]): Project | undefined {
  if (!task) return undefined
  const id = task.projectId ?? task.projectIds?.[0]
  if (!id) return undefined
  return projects.find((p) => p.id === id)
}

const KIND_LABEL: Record<string, string> = {
  focus: "Фокус",
  break: "Перерыв",
  free: "Свободная сессия",
}

/**
 * Aggregate sessions into labeled buckets. Sorted by minutes desc.
 */
export function buildTimeDistribution(
  sessions: TimeSession[],
  options: TimeDistributionOptions,
): TimeBucket[] {
  const {
    from,
    to,
    preferProject = true,
    byDirection = false,
    tasks = [],
    projects = [],
    directions = [],
  } = options

  const map = new Map<string, { label: string; minutes: number; sessions: number }>()

  const add = (key: string, label: string, minutes: number) => {
    const mins = Number.isFinite(minutes) ? Math.max(0, minutes) : 0
    const prev = map.get(key)
    if (prev) {
      prev.minutes += mins
      prev.sessions += 1
    } else {
      map.set(key, { label, minutes: mins, sessions: 1 })
    }
  }

  for (const session of sessions) {
    const date = sessionDate(session)
    if (!inRange(date, from, to)) continue
    const mins = session.durationMinutes ?? 0
    if (mins <= 0) continue

    const task = taskForSession(session, tasks)
    const project = projectForTask(task, projects)

    if (byDirection && project?.directionId) {
      const dir = directions.find((d) => d.id === project.directionId)
      add(`direction:${project.directionId}`, dir?.title ?? "Направление", mins)
      continue
    }

    if (preferProject && project) {
      add(`project:${project.id}`, project.title, mins)
      continue
    }

    if (task) {
      add(`label:task:${task.id}`, task.title, mins)
      continue
    }

    if (session.title?.trim()) {
      const title = session.title.trim()
      add(`label:${title}`, title, mins)
      continue
    }

    const kind = session.kind || "free"
    add(`kind:${kind}`, KIND_LABEL[kind] ?? kind, mins)
  }

  const total = [...map.values()].reduce((s, b) => s + b.minutes, 0)
  const buckets: TimeBucket[] = [...map.entries()].map(([key, value]) => ({
    key: key as TimeBucketKey,
    label: value.label,
    minutes: Math.round(value.minutes * 10) / 10,
    sessions: value.sessions,
    percent: total > 0 ? Math.round((value.minutes / total) * 100) : 0,
  }))

  buckets.sort((a, b) => b.minutes - a.minutes || a.label.localeCompare(b.label, "ru"))
  return buckets
}

/** Total focus/break/free minutes in range (ignores project grouping). */
export function summarizeByKind(
  sessions: TimeSession[],
  from: string,
  to: string,
): { focus: number; break: number; free: number; total: number } {
  let focus = 0
  let brk = 0
  let free = 0
  for (const session of sessions) {
    const date = sessionDate(session)
    if (!inRange(date, from, to)) continue
    const mins = session.durationMinutes ?? 0
    if (mins <= 0) continue
    if (session.kind === "focus") focus += mins
    else if (session.kind === "break") brk += mins
    else free += mins
  }
  return {
    focus: Math.round(focus * 10) / 10,
    break: Math.round(brk * 10) / 10,
    free: Math.round(free * 10) / 10,
    total: Math.round((focus + brk + free) * 10) / 10,
  }
}

export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} мин`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} ч ${rest} мин` : `${h} ч`
}
