/**
 * Day-scoped habits and tasks for the journal (PRODUCT_SPECIFICATION §5.1).
 */
import type { Habit, HabitLog, Task } from "./types"

function weekdayUTC(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
}

export function habitsForDate(habits: Habit[], date: string): Habit[] {
  const wd = weekdayUTC(date)
  return habits.filter(
    (h) =>
      h.active &&
      !h.archived &&
      (!h.startDate || date >= h.startDate) &&
      (!h.endDate || date <= h.endDate) &&
      h.schedule.days.includes(wd),
  )
}

export function habitLogFor(
  logs: HabitLog[],
  habitId: string,
  date: string,
): HabitLog | undefined {
  return logs.find((l) => l.habitId === habitId && l.date === date)
}

export function isHabitDone(
  log: HabitLog | undefined,
  habit?: Pick<Habit, "measurementType" | "targetValue">,
): boolean {
  if (!log || log.skipped) return false
  if (log.value === true) return true
  if (typeof log.value !== "number") return false
  const target =
    habit?.measurementType !== "boolean" && habit?.targetValue != null && habit.targetValue > 0
      ? habit.targetValue
      : 1
  return log.value >= target
}

function taskDay(task: Task): string | undefined {
  return task.scheduledDate || task.dueDate || task.startAt?.slice(0, 10)
}

export function tasksForDate(tasks: Task[], date: string): Task[] {
  return tasks.filter((t) => {
    if (t.archived || t.deletedAt) return false
    return taskDay(t) === date
  })
}

export function openTasksForDate(tasks: Task[], date: string): Task[] {
  return tasksForDate(tasks, date).filter((t) => t.status !== "done" && t.status !== "cancelled")
}

export function doneTasksForDate(tasks: Task[], date: string): Task[] {
  return tasksForDate(tasks, date).filter((t) => t.status === "done")
}

export function overdueOpenTasks(tasks: Task[], date: string): Task[] {
  return tasks.filter((t) => {
    if (t.archived || t.deletedAt || t.status === "done" || t.status === "cancelled") return false
    return Boolean(t.dueDate && t.dueDate < date)
  })
}
