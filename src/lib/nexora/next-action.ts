/**
 * «Чем заняться?» — rule-based next-task picker (PRODUCT_SPECIFICATION §10).
 * Transparent weights, no AI. Scores open unblocked tasks and explains why.
 */
import type { Priority, Project, Task } from "./types"

const PRIORITY_LABEL: Record<string, string> = {
  none: "Без приоритета",
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
  critical: "Критический",
}

/** Date-only YYYY-MM-DD arithmetic in UTC. */
function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function isOpenTask(task: Task): boolean {
  return !task.archived && task.status !== "done" && task.status !== "cancelled"
}

function isBlocked(task: Task, tasks: Task[]): boolean {
  if (!task.dependsOn?.length) return false
  return task.dependsOn.some((id) => {
    const dep = tasks.find((item) => item.id === id)
    if (!dep || dep.archived || dep.status === "cancelled") return false
    return dep.status !== "done"
  })
}

function isStaleProject(project: Project, today: string): boolean {
  if (project.archived || project.status !== "active") return false
  const updated = project.updatedAt.slice(0, 10)
  return updated <= addDays(today, -14)
}

/** Default weights; callers may override for personalisation. */
export const DEFAULT_NEXT_ACTION_WEIGHTS = {
  priorityNone: 0,
  priorityLow: 1,
  priorityMedium: 3,
  priorityHigh: 5,
  priorityCritical: 8,
  overdue: 6,
  dueToday: 4,
  dueSoon: 2,
  inProgress: 3,
  scheduledToday: 2,
  fitsTimeBox: 2,
  exceedsTimeBox: -4,
  lowEnergyShort: 2,
  lowEnergyLong: -2,
  staleTask: 2,
  staleProject: 2,
  hasEstimate: 0.5,
} as const

export type NextActionWeights = { -readonly [K in keyof typeof DEFAULT_NEXT_ACTION_WEIGHTS]: number }

export type NextActionOptions = {
  /** Available minutes (time-box filter / boost). */
  minutes?: number
  /** Energy 1–10; ≤4 prefers short tasks. */
  energy?: number
  /** Task ids already shown / dismissed in this session. */
  skip?: string[]
  /** Projects for stale-project boost. */
  projects?: Project[]
  /** Days without update after which a task is “stale”. Default 7. */
  staleTaskDays?: number
  /** Override scoring weights. */
  weights?: Partial<NextActionWeights>
  /** How many ranked candidates to return from rankNextActions. Default 5. */
  limit?: number
}

export type ScoredSuggestion = {
  task: Task
  reasons: string[]
  score: number
  breakdown: Array<{ key: string; points: number; label: string }>
}

function priorityPoints(priority: Priority, w: NextActionWeights): number {
  switch (priority) {
    case "critical":
      return w.priorityCritical
    case "high":
      return w.priorityHigh
    case "medium":
      return w.priorityMedium
    case "low":
      return w.priorityLow
    default:
      return w.priorityNone
  }
}

function daysBetween(fromISO: string, toISO: string): number {
  const a = Date.parse(`${fromISO.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${toISO.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.floor((b - a) / 86_400_000)
}

function isStaleTask(task: Task, today: string, days: number): boolean {
  const updated = (task.updatedAt || task.createdAt || "").slice(0, 10)
  if (!updated) return false
  return updated <= addDays(today, -days)
}

/**
 * Score a single open task. Pure function for tests and UI explainability.
 */
export function scoreTaskForNextAction(
  task: Task,
  today: string,
  options: NextActionOptions = {},
): ScoredSuggestion {
  const w: NextActionWeights = { ...DEFAULT_NEXT_ACTION_WEIGHTS, ...options.weights }
  const staleDays = options.staleTaskDays ?? 7
  const breakdown: ScoredSuggestion["breakdown"] = []
  const reasons: string[] = []
  let score = 0

  const p = priorityPoints(task.priority, w)
  score += p
  breakdown.push({ key: "priority", points: p, label: `приоритет ${PRIORITY_LABEL[task.priority] ?? task.priority}` })
  if (task.priority === "high" || task.priority === "critical") {
    reasons.push(`приоритет — ${(PRIORITY_LABEL[task.priority] ?? task.priority).toLowerCase()}`)
  }

  if (task.dueDate && task.dueDate < today) {
    score += w.overdue
    breakdown.push({ key: "overdue", points: w.overdue, label: "просрочена" })
    reasons.push("срок уже прошёл")
  } else if (task.dueDate === today) {
    score += w.dueToday
    breakdown.push({ key: "dueToday", points: w.dueToday, label: "срок сегодня" })
    reasons.push("срок сегодня")
  } else if (task.dueDate && task.dueDate <= addDays(today, 2)) {
    score += w.dueSoon
    breakdown.push({ key: "dueSoon", points: w.dueSoon, label: "срок близко" })
    reasons.push("срок близко")
  }

  if (task.status === "in_progress") {
    score += w.inProgress
    breakdown.push({ key: "inProgress", points: w.inProgress, label: "уже в работе" })
    reasons.push("уже в работе")
  }

  if (task.scheduledDate === today) {
    score += w.scheduledToday
    breakdown.push({ key: "scheduledToday", points: w.scheduledToday, label: "в плане на сегодня" })
    reasons.push("стоит в плане на сегодня")
  }

  if (options.minutes != null && Number.isFinite(options.minutes)) {
    if (task.estimatedMinutes != null && Number.isFinite(task.estimatedMinutes)) {
      if (task.estimatedMinutes <= options.minutes) {
        score += w.fitsTimeBox
        breakdown.push({ key: "fitsTimeBox", points: w.fitsTimeBox, label: `≤ ${options.minutes} мин` })
        reasons.push(`укладывается в ${options.minutes} мин`)
      } else {
        score += w.exceedsTimeBox
        breakdown.push({ key: "exceedsTimeBox", points: w.exceedsTimeBox, label: "дольше окна" })
        reasons.push("дольше, чем есть времени")
      }
    }
  }

  if (options.energy !== undefined && options.energy <= 4) {
    const est = task.estimatedMinutes ?? 30
    if (est <= 30) {
      score += w.lowEnergyShort
      breakdown.push({ key: "lowEnergyShort", points: w.lowEnergyShort, label: "коротко при низкой энергии" })
      reasons.push("короткое дело при низкой энергии")
    } else {
      score += w.lowEnergyLong
      breakdown.push({ key: "lowEnergyLong", points: w.lowEnergyLong, label: "долго при низкой энергии" })
    }
  }

  if (isStaleTask(task, today, staleDays)) {
    score += w.staleTask
    breakdown.push({ key: "staleTask", points: w.staleTask, label: `без обновления > ${staleDays} дн` })
    reasons.push("давно не обновлялась")
  }

  if (options.projects?.length) {
    const projectIds = new Set(
      [task.projectId, ...(task.projectIds ?? [])].filter((id): id is string => Boolean(id)),
    )
    const staleProj = options.projects.find(
      (p) => projectIds.has(p.id) && isStaleProject(p, today),
    )
    if (staleProj) {
      score += w.staleProject
      breakdown.push({ key: "staleProject", points: w.staleProject, label: "проект без движения" })
      reasons.push("проект давно без обновлений")
    }
  }

  if (task.estimatedMinutes != null && Number.isFinite(task.estimatedMinutes)) {
    score += w.hasEstimate
    breakdown.push({ key: "hasEstimate", points: w.hasEstimate, label: "есть оценка" })
  }

  if (reasons.length === 0) reasons.push("ничего срочнее не нашлось")

  return {
    task,
    reasons: reasons.slice(0, 4),
    score,
    breakdown: breakdown.filter((b) => b.points !== 0),
  }
}

/**
 * Rank open, unblocked tasks. Highest score first; ties by earlier due date.
 */
export function rankNextActions(
  tasks: Task[],
  today: string,
  options: NextActionOptions = {},
): ScoredSuggestion[] {
  const skip = new Set(options.skip ?? [])
  const limit = options.limit ?? 5
  const scored: ScoredSuggestion[] = []

  for (const task of tasks) {
    if (!isOpenTask(task) || skip.has(task.id) || task.status === "waiting") continue
    if (isBlocked(task, tasks)) continue
    scored.push(scoreTaskForNextAction(task, today, options))
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const dueA = a.task.dueDate ?? "9999-99-99"
    const dueB = b.task.dueDate ?? "9999-99-99"
    if (dueA !== dueB) return dueA < dueB ? -1 : 1
    return a.task.title.localeCompare(b.task.title, "ru")
  })

  return scored.slice(0, Math.max(1, limit))
}

/**
 * Single best suggestion (dashboard widget / quick action).
 */
export function pickNextAction(
  tasks: Task[],
  today: string,
  options: NextActionOptions = {},
): ScoredSuggestion | null {
  const ranked = rankNextActions(tasks, today, { ...options, limit: 1 })
  return ranked[0] ?? null
}

/** Days since last update (for UI / diagnostics). */
export function taskIdleDays(task: Task, today: string): number {
  const updated = (task.updatedAt || task.createdAt || "").slice(0, 10)
  if (!updated) return 0
  return Math.max(0, daysBetween(updated, today))
}
