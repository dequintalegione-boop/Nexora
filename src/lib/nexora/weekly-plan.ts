/**
 * Weekly planning helpers (PRODUCT_SPECIFICATION §11.1).
 */
import type { Direction, Goal, Habit, HabitLog, Project, Task, TimeSession } from "./types"

function addDays(value: string, amount: number): string {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  dt.setUTCDate(dt.getUTCDate() + amount)
  return dt.toISOString().slice(0, 10)
}

function startOfWeek(value: string, weekStartsOn: 0 | 1): string {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  const diff = (dt.getUTCDay() - weekStartsOn + 7) % 7
  dt.setUTCDate(dt.getUTCDate() - diff)
  return dt.toISOString().slice(0, 10)
}

export type WeekBounds = {
  start: string
  end: string
  days: string[]
}

export function weekBounds(anchorDate: string, weekStartsOn: 0 | 1): WeekBounds {
  const start = startOfWeek(anchorDate, weekStartsOn)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  return { start, end: days[6]!, days }
}

function taskDate(task: Task): string | undefined {
  return task.scheduledDate || task.dueDate || task.startAt?.slice(0, 10)
}

function isOpenTask(task: Task): boolean {
  return !task.archived && !task.deletedAt && task.status !== "done" && task.status !== "cancelled"
}

export type DayPlan = {
  date: string
  tasks: Task[]
  due: Task[]
  estimatedMinutes: number
}

export type WeeklyPlanSnapshot = {
  bounds: WeekBounds
  byDay: DayPlan[]
  unscheduledOpen: Task[]
  deadlines: Task[]
  priorityProjects: Project[]
  weeklyGoals: Goal[]
  focusDirections: Array<{ direction: Direction; taskCount: number; projectCount: number }>
  availableMinutesHint: number
  plannedMinutes: number
}

function projectActivityScore(project: Project, tasks: Task[], sessions: TimeSession[], week: WeekBounds): number {
  const related = tasks.filter(
    (t) =>
      !t.archived &&
      !t.deletedAt &&
      (t.projectId === project.id || (t.projectIds ?? []).includes(project.id)),
  )
  const open = related.filter(isOpenTask).length
  const doneInWeek = related.filter((t) => {
    if (t.status !== "done") return false
    const d = (t.completedAt || t.updatedAt || "").slice(0, 10)
    return d >= week.start && d <= week.end
  }).length
  // Time sessions belong to tasks in the current data model. Attribute their
  // minutes to a project through the task relation instead of reading a
  // non-existent TimeSession.projectId field.
  const relatedTaskIds = new Set(related.map((task) => task.id))
  const sessionMin = sessions
    .filter((session) => {
      const day = session.startedAt.slice(0, 10)
      return (
        session.taskId != null &&
        relatedTaskIds.has(session.taskId) &&
        day >= week.start &&
        day <= week.end
      )
    })
    .reduce((acc, session) => acc + (session.durationMinutes || 0), 0)
  return open * 3 + doneInWeek * 2 + Math.min(20, Math.floor(sessionMin / 15))
}

export function buildWeeklyPlan(input: {
  anchorDate: string
  weekStartsOn: 0 | 1
  tasks: Task[]
  projects: Project[]
  goals: Goal[]
  directions: Direction[]
  sessions: TimeSession[]
  workdayMinutes?: number
  availableMinutesPerWeek?: number
}): WeeklyPlanSnapshot {
  const workday = input.workdayMinutes ?? 240
  const bounds = weekBounds(input.anchorDate, input.weekStartsOn)
  const tasks = input.tasks.filter((t) => !t.deletedAt && !t.archived)

  const byDay: DayPlan[] = bounds.days.map((date) => {
    const dayTasks = tasks.filter((t) => taskDate(t) === date)
    const due = tasks.filter((t) => t.dueDate === date)
    const estimatedMinutes = dayTasks.reduce((acc, t) => acc + (t.estimatedMinutes || 0), 0)
    return { date, tasks: dayTasks, due, estimatedMinutes }
  })

  const unscheduledOpen = tasks.filter((t) => isOpenTask(t) && !taskDate(t))

  const deadlines = tasks
    .filter((t) => isOpenTask(t) && t.dueDate && t.dueDate >= bounds.start && t.dueDate <= bounds.end)
    .sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""))

  const activeProjects = input.projects.filter((p) => !p.archived && p.status === "active")
  const priorityProjects = [...activeProjects]
    .map((p) => ({ p, score: projectActivityScore(p, input.tasks, input.sessions, bounds) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.p)

  const weeklyGoals = input.goals.filter(
    (g) =>
      !g.archived &&
      g.status === "active" &&
      (g.horizon === "weekly" ||
        (g.targetDate && g.targetDate >= bounds.start && g.targetDate <= bounds.end)),
  )

  const focusDirections = input.directions
    .map((direction) => {
      const projectCount = activeProjects.filter((p) => p.directionId === direction.id).length
      const taskCount = tasks.filter((t) => {
        if (!isOpenTask(t)) return false
        if (t.directionId === direction.id) return true
        const pids = t.projectIds ?? (t.projectId ? [t.projectId] : [])
        return pids.some((id) => activeProjects.find((p) => p.id === id)?.directionId === direction.id)
      }).length
      return { direction, taskCount, projectCount }
    })
    .filter((x) => x.taskCount > 0 || x.projectCount > 0)
    .sort((a, b) => b.taskCount - a.taskCount)

  const plannedMinutes = byDay.reduce((acc, d) => acc + d.estimatedMinutes, 0)
  const configuredCapacity = input.availableMinutesPerWeek
  const availableMinutesHint = typeof configuredCapacity === "number" && Number.isFinite(configuredCapacity)
    ? Math.max(0, Math.min(10_080, Math.round(configuredCapacity)))
    : workday * 5

  return {
    bounds,
    byDay,
    unscheduledOpen,
    deadlines,
    priorityProjects,
    weeklyGoals,
    focusDirections,
    availableMinutesHint,
    plannedMinutes,
  }
}

export type WeeklyReviewReport = {
  bounds: WeekBounds
  plannedTaskIds: string[]
  completedTaskIds: string[]
  remainingTaskIds: string[]
  completedCount: number
  plannedCount: number
  completionRate: number
  habitStats: { habitId: string; title: string; done: number; expected: number; rate: number }[]
  moodAvg?: number
  energyAvg?: number
  sessionMinutes: number
  goalsTouched: Goal[]
  notes: string[]
}

export function buildWeeklyReview(input: {
  anchorDate: string
  weekStartsOn: 0 | 1
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  entries: Array<{ date: string; mood?: number; energy?: number }>
  sessions: TimeSession[]
  goals: Goal[]
}): WeeklyReviewReport {
  const bounds = weekBounds(input.anchorDate, input.weekStartsOn)
  const planned = input.tasks.filter((t) => {
    if (t.deletedAt || t.status === "cancelled") return false
    const d = taskDate(t)
    return Boolean(d && d >= bounds.start && d <= bounds.end)
  })
  const plannedTaskIds = planned.map((t) => t.id)
  const completed = planned.filter((t) => t.status === "done")
  const remaining = planned.filter((t) => t.status !== "done")
  const completedTaskIds = completed.map((t) => t.id)
  const remainingTaskIds = remaining.map((t) => t.id)

  const plannedCount = planned.length
  const completedCount = completed.length
  const completionRate = plannedCount === 0 ? 0 : Math.round((completedCount / plannedCount) * 100)

  const habitStats = input.habits
    .filter((h) => h.active && !h.archived)
    .map((habit) => {
      let expected = 0
      let done = 0
      for (const day of bounds.days) {
        const [y, m, d] = day.split("-").map(Number)
        const wd = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
        if (!habit.schedule.days.includes(wd)) continue
        expected += 1
        const log = input.habitLogs.find((l) => l.habitId === habit.id && l.date === day)
        if (log && !log.skipped && (log.value === true || (typeof log.value === "number" && log.value > 0))) {
          done += 1
        }
      }
      return {
        habitId: habit.id,
        title: habit.title,
        done,
        expected,
        rate: expected === 0 ? 0 : Math.round((done / expected) * 100),
      }
    })
    .filter((h) => h.expected > 0)

  const weekEntries = input.entries.filter((e) => e.date >= bounds.start && e.date <= bounds.end)
  const moods = weekEntries.map((e) => e.mood).filter((v): v is number => typeof v === "number")
  const energies = weekEntries.map((e) => e.energy).filter((v): v is number => typeof v === "number")
  const moodAvg = moods.length ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : undefined
  const energyAvg = energies.length
    ? Math.round((energies.reduce((a, b) => a + b, 0) / energies.length) * 10) / 10
    : undefined

  const sessionMinutes = input.sessions
    .filter((s) => {
      const d = s.startedAt.slice(0, 10)
      return d >= bounds.start && d <= bounds.end
    })
    .reduce((acc, s) => acc + (s.durationMinutes || 0), 0)

  const goalsTouched = input.goals.filter((g) => {
    if (g.archived) return false
    const updated = (g.updatedAt || "").slice(0, 10)
    return (
      (updated >= bounds.start && updated <= bounds.end) ||
      (g.targetDate && g.targetDate >= bounds.start && g.targetDate <= bounds.end) ||
      g.horizon === "weekly"
    )
  })

  const notes: string[] = []
  if (completionRate < 50 && plannedCount > 0)
    notes.push("Меньше половины запланированных задач закрыто — стоит уменьшить объём на следующую неделю.")
  if (completionRate >= 80 && plannedCount > 0)
    notes.push("Сильное выполнение плана — можно чуть поднять нагрузку или добавить stretch-цели.")
  if (unscheduledPressure(input.tasks) > 8)
    notes.push("Много задач без даты — разложите их по дням на планировании.")
  if (sessionMinutes < 60 && plannedCount > 3)
    notes.push("Мало учтённого времени относительно плана — фиксируйте сессии таймера.")

  return {
    bounds,
    plannedTaskIds,
    completedTaskIds,
    remainingTaskIds,
    completedCount,
    plannedCount,
    completionRate,
    habitStats,
    moodAvg,
    energyAvg,
    sessionMinutes,
    goalsTouched,
    notes,
  }
}

function unscheduledPressure(tasks: Task[]): number {
  return tasks.filter((t) => isOpenTask(t) && !taskDate(t)).length
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h <= 0) return `${m} мин`
  if (m === 0) return `${h} ч`
  return `${h} ч ${m} мин`
}
/** Parse user-authored weekly outcomes, preserving order and removing blanks/duplicates. */
export function parseWeeklyOutcomes(source: string): string[] {
  return [...new Set(source.split(/\r?\n/).map((value) => value.trim()).filter(Boolean))].slice(0, 12)
}

/** Put one weekly outcome on each line for the multiline editor. */
export function formatWeeklyOutcomes(outcomes: string[]): string {
  return outcomes.join("\n")
}
