/**
 * Habit history, streaks and heatmap (PRODUCT_SPECIFICATION §6.3).
 * Pure functions over Habit + HabitLog — no store coupling.
 */
import type { Habit, HabitLog } from "./types"

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function weekday(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
}

function isScheduled(habit: Habit, date: string): boolean {
  if (!habit.active || habit.archived) return false
  if (habit.startDate && date < habit.startDate) return false
  if (habit.endDate && date > habit.endDate) return false
  return habit.schedule.days.includes(weekday(date))
}

function isDoneLog(habit: Habit, log: HabitLog | undefined): boolean {
  if (!log || log.skipped) return false
  if (habit.measurementType === "boolean") return log.value === true || log.value === 1
  const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : 1
  return Number(log.value) >= target
}

export type HeatCellStatus = "empty" | "done" | "partial" | "skipped" | "missed" | "off"

export type HabitHeatCell = {
  date: string
  status: HeatCellStatus
  /** 0..1 intensity for heat coloring (done=1, partial≈0.5, else 0). */
  intensity: number
}

export type HabitHistoryStats = {
  habitId: string
  /** Scheduled days in the window. */
  due: number
  /** Fully completed scheduled days. */
  done: number
  /** Partial progress (numeric/duration below target). */
  partial: number
  /** Explicit skips. */
  skipped: number
  /** Scheduled but no log. */
  missed: number
  /** Regularity % = done / due * 100 (0 if due=0). */
  regularity: number
  currentStreak: number
  longestStreak: number
}

function logFor(habitId: string, date: string, logs: HabitLog[]): HabitLog | undefined {
  return logs.find((log) => log.habitId === habitId && log.date === date)
}

function cellStatus(habit: Habit, date: string, log: HabitLog | undefined): HabitHeatCell {
  if (!isScheduled(habit, date)) {
    return { date, status: "off", intensity: 0 }
  }
  if (!log) {
    // Future days are empty, past without log = missed
    return { date, status: "empty", intensity: 0 }
  }
  if (log.skipped) {
    return { date, status: "skipped", intensity: 0 }
  }
  if (isDoneLog(habit, log)) {
    return { date, status: "done", intensity: 1 }
  }
  if (habit.measurementType !== "boolean") {
    const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : 1
    const value = Number(log.value)
    if (value > 0 && value < target) {
      return { date, status: "partial", intensity: Math.min(0.9, value / target) }
    }
  }
  return { date, status: "missed", intensity: 0 }
}

/**
 * Build a day-grid heatmap ending at `today`, spanning `days` (default 84 ≈ 12 weeks).
 */
export function buildHabitHeatmap(
  habit: Habit,
  logs: HabitLog[],
  today: string,
  days = 84,
): HabitHeatCell[] {
  const cells: HabitHeatCell[] = []
  const span = Math.max(1, Math.min(366, Math.floor(days)))
  for (let i = span - 1; i >= 0; i--) {
    const date = addDays(today, -i)
    const log = logFor(habit.id, date, logs)
    let cell = cellStatus(habit, date, log)
    // Past scheduled empty → missed for stats/display after today comparison
    if (cell.status === "empty" && date < today) {
      cell = { ...cell, status: "missed" }
    }
    cells.push(cell)
  }
  return cells
}

export function computeHabitHistoryStats(
  habit: Habit,
  logs: HabitLog[],
  today: string,
  days = 30,
): HabitHistoryStats {
  const span = Math.max(1, Math.min(365, Math.floor(days)))
  let due = 0
  let done = 0
  let partial = 0
  let skipped = 0
  let missed = 0

  for (let i = 0; i < span; i++) {
    const date = addDays(today, -i)
    if (!isScheduled(habit, date)) continue
    due += 1
    const log = logFor(habit.id, date, logs)
    if (!log) {
      if (date <= today) missed += 1
      continue
    }
    if (log.skipped) {
      skipped += 1
      continue
    }
    if (isDoneLog(habit, log)) {
      done += 1
      continue
    }
    const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : 1
    if (habit.measurementType !== "boolean" && Number(log.value) > 0 && Number(log.value) < target) {
      partial += 1
    } else {
      missed += 1
    }
  }

  return {
    habitId: habit.id,
    due,
    done,
    partial,
    skipped,
    missed,
    regularity: due === 0 ? 0 : Math.round((done / due) * 100),
    currentStreak: currentStreak(habit, logs, today),
    longestStreak: longestStreak(habit, logs),
  }
}

export function currentStreak(habit: Habit, logs: HabitLog[], today: string): number {
  let cursor = today
  const todayLog = logFor(habit.id, today, logs)
  if (!isDoneLog(habit, todayLog)) {
    cursor = addDays(today, -1)
  }
  let count = 0
  for (let i = 0; i < 400; i++) {
    if (habit.startDate && cursor < habit.startDate) break
    if (!isScheduled(habit, cursor)) {
      cursor = addDays(cursor, -1)
      continue
    }
    const log = logFor(habit.id, cursor, logs)
    if (log?.skipped) {
      cursor = addDays(cursor, -1)
      continue
    }
    if (isDoneLog(habit, log)) {
      count += 1
      cursor = addDays(cursor, -1)
      continue
    }
    break
  }
  return count
}

export function longestStreak(habit: Habit, logs: HabitLog[]): number {
  const dates = logs
    .filter((log) => log.habitId === habit.id && isDoneLog(habit, log))
    .map((log) => log.date)
    .sort()
  if (dates.length === 0) return 0
  let best = 1
  let run = 1
  for (let i = 1; i < dates.length; i++) {
    const prev = dates[i - 1]!
    const cur = dates[i]!
    let expected = addDays(prev, 1)
    while (expected < cur && !isScheduled(habit, expected)) {
      expected = addDays(expected, 1)
    }
    if (expected === cur) run += 1
    else run = 1
    if (run > best) best = run
  }
  return best
}

/** CSS-friendly level 0..4 from intensity (GitHub-style). */
export function heatLevel(intensity: number, status: HeatCellStatus): number {
  if (status === "off" || status === "empty") return 0
  if (status === "skipped" || status === "missed") return 0
  if (status === "partial") return intensity >= 0.5 ? 2 : 1
  if (intensity >= 0.9) return 4
  if (intensity >= 0.6) return 3
  if (intensity >= 0.3) return 2
  return intensity > 0 ? 1 : 0
}
