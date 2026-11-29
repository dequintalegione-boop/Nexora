import type { DailyEntry, Habit, HabitLog } from "./types"

export type CalendarDailyActivity = {
  habitsDue: number
  habitsDone: number
  habitsPartial: number
  habitsSkipped: number
  hasJournalEntry: boolean
  journalMood?: number
  journalEnergy?: number
  journalFocus?: string
}

/** UTC weekday for a date-only value, matching persisted habit schedules. */
function weekday(date: string): number {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(year!, (month ?? 1) - 1, day ?? 1)).getUTCDay()
}

function isHabitScheduled(habit: Habit, date: string): boolean {
  if (!habit.active || habit.archived) return false
  if (habit.startDate && date < habit.startDate) return false
  if (habit.endDate && date > habit.endDate) return false
  return habit.schedule.days.includes(weekday(date))
}

function isHabitComplete(habit: Habit, log: HabitLog | undefined): boolean {
  if (!log || log.skipped) return false
  if (habit.measurementType === "boolean") return log.value === true || log.value === 1
  const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : 1
  return Number(log.value) >= target
}

function isHabitPartial(habit: Habit, log: HabitLog | undefined): boolean {
  if (!log || log.skipped || habit.measurementType === "boolean") return false
  const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : 1
  const value = Number(log.value)
  return value > 0 && value < target
}

/**
 * Summarize habit completion and journal presence for calendar day markers.
 * The helper only reads existing domain data and never materializes tasks.
 */
export function getCalendarDailyActivity(
  habits: readonly Habit[],
  habitLogs: readonly HabitLog[],
  entries: readonly DailyEntry[],
  days: readonly string[],
): Map<string, CalendarDailyActivity> {
  const logsByKey = new Map<string, HabitLog>()
  for (const log of habitLogs) {
    logsByKey.set(`${log.habitId}::${log.date}`, log)
  }

  const entriesByDay = new Map(entries.map((entry) => [entry.date, entry]))
  const result = new Map<string, CalendarDailyActivity>()

  for (const date of days) {
    let habitsDue = 0
    let habitsDone = 0
    let habitsPartial = 0
    let habitsSkipped = 0

    for (const habit of habits) {
      if (!isHabitScheduled(habit, date)) continue
      habitsDue += 1
      const log = logsByKey.get(`${habit.id}::${date}`)
      if (log?.skipped) {
        habitsSkipped += 1
      } else if (isHabitComplete(habit, log)) {
        habitsDone += 1
      } else if (isHabitPartial(habit, log)) {
        habitsPartial += 1
      }
    }

    const entry = entriesByDay.get(date)
    result.set(date, {
      habitsDue,
      habitsDone,
      habitsPartial,
      habitsSkipped,
      hasJournalEntry: Boolean(entry),
      journalMood: entry?.mood,
      journalEnergy: entry?.energy,
      journalFocus: entry?.focus,
    })
  }

  return result
}
