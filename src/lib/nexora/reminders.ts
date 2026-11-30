import type { Habit, Task, TaskReminder } from "./types"
function isHabitScheduled(habit: Habit, date: string): boolean {
  if (!habit.active || habit.archived) return false
  if (habit.startDate && date < habit.startDate) return false
  if (habit.endDate && date > habit.endDate) return false
  const [year, month, day] = date.slice(0, 10).split("-").map(Number)
  if (![year, month, day].every(Number.isFinite)) return false
  const dayOfWeek = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()
  return Array.isArray(habit.schedule?.days) && habit.schedule.days.includes(dayOfWeek)
}

const MAX_REMINDER_LATENESS_MS = 15 * 60 * 1000

function parseLocalDateTime(value: string): number | null {
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

/** Resolves a reminder to an absolute timestamp using the task's start or due date. */
export function getTaskReminderTimestamp(task: Task, reminder: TaskReminder): number | null {
  if (!reminder.enabled) return null
  if (reminder.at) return parseLocalDateTime(reminder.at)
  if (reminder.minutesBefore == null || !Number.isFinite(reminder.minutesBefore) || reminder.minutesBefore < 0) {
    return null
  }

  const anchor = reminder.anchor ?? "start"
  const anchorValue = anchor === "due"
    ? (task.dueDate ? `${task.dueDate}T09:00` : undefined)
    : (task.startAt ?? (task.scheduledDate ? `${task.scheduledDate}T09:00` : undefined))
  if (!anchorValue) return null

  const timestamp = parseLocalDateTime(anchorValue)
  return timestamp == null ? null : timestamp - reminder.minutesBefore * 60_000
}

export interface DueTaskReminder {
  task: Task
  reminder: TaskReminder
  scheduledAt: number
}

/**
 * Returns reminders due now, ignoring stale reminders and already delivered ones.
 * The short lateness window prevents a reopened app from flooding the user with old alerts.
 */
export function getDueTaskReminders(
  tasks: Task[],
  now = Date.now(),
  maxLatenessMs = MAX_REMINDER_LATENESS_MS,
): DueTaskReminder[] {
  const due: DueTaskReminder[] = []
  for (const task of tasks) {
    if (task.archived || task.deletedAt || task.status === "done" || task.status === "cancelled") continue
    for (const reminder of task.reminders ?? []) {
      const scheduledAt = getTaskReminderTimestamp(task, reminder)
      if (scheduledAt == null || scheduledAt > now || scheduledAt < now - maxLatenessMs) continue
      if (reminder.lastTriggeredAt) continue
      due.push({ task, reminder, scheduledAt })
    }
  }
  return due.sort((a, b) => a.scheduledAt - b.scheduledAt)
}


export interface DueHabitReminder {
  habit: Habit
  scheduledAt: number
}

/** Resolve a habit's local reminder time on a date where it is scheduled. */
export function getHabitReminderTimestamp(habit: Habit, date: string): number | null {
  if (!habit.reminderTime || !isHabitScheduled(habit, date)) return null
  const match = /^(?:[01]\d|2[0-3]):[0-5]\d$/.exec(habit.reminderTime)
  if (!match) return null

  const [year, month, day] = date.slice(0, 10).split("-").map(Number)
  const [hour, minute] = habit.reminderTime.split(":").map(Number)
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null

  const timestamp = new Date(year!, month! - 1, day!, hour!, minute!, 0, 0).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

/** Returns scheduled habit reminders in the short delivery window, in local time. */
export function getDueHabitReminders(
  habits: Habit[],
  now = Date.now(),
  maxLatenessMs = MAX_REMINDER_LATENESS_MS,
): DueHabitReminder[] {
  const localNow = new Date(now)
  if (!Number.isFinite(localNow.getTime())) return []
  const today = [
    localNow.getFullYear(),
    String(localNow.getMonth() + 1).padStart(2, "0"),
    String(localNow.getDate()).padStart(2, "0"),
  ].join("-")
  const lateness = Number.isFinite(maxLatenessMs) ? Math.max(0, maxLatenessMs) : MAX_REMINDER_LATENESS_MS

  return habits
    .flatMap((habit) => {
      const scheduledAt = getHabitReminderTimestamp(habit, today)
      if (scheduledAt == null || scheduledAt > now || scheduledAt < now - lateness) return []
      return [{ habit, scheduledAt }]
    })
    .sort((a, b) => a.scheduledAt - b.scheduledAt)
}
