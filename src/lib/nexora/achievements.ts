import type { Goal, Habit, HabitLog, Project, Task, TimeSession } from "./types"

export type AchievementId =
  | "first_task_done"
  | "tasks_10"
  | "tasks_50"
  | "tasks_100"
  | "habit_streak_7"
  | "habit_streak_30"
  | "project_completed"
  | "goal_completed"
  | "focus_hours_10"
  | "focus_hours_50"
  | "journal_7_days"
  | "recurring_series"

export type AchievementDefinition = {
  id: AchievementId
  title: string
  description: string
  /** How the achievement is evaluated — shown to the user for transparency. */
  rule: string
  category: "tasks" | "habits" | "projects" | "goals" | "time" | "journal"
}

export type AchievementStatus = AchievementDefinition & {
  unlocked: boolean
  unlockedAt?: string
  progress: number
  target: number
  detail?: string
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: "first_task_done",
    title: "Первый шаг",
    description: "Завершить хотя бы одну задачу",
    rule: "Есть задача со статусом «готово» или с completedAt",
    category: "tasks",
  },
  {
    id: "tasks_10",
    title: "Десятка",
    description: "Завершить 10 задач",
    rule: "Количество завершённых задач ≥ 10",
    category: "tasks",
  },
  {
    id: "tasks_50",
    title: "Полтинник",
    description: "Завершить 50 задач",
    rule: "Количество завершённых задач ≥ 50",
    category: "tasks",
  },
  {
    id: "tasks_100",
    title: "Сотня",
    description: "Завершить 100 задач",
    rule: "Количество завершённых задач ≥ 100",
    category: "tasks",
  },
  {
    id: "habit_streak_7",
    title: "Неделя дисциплины",
    description: "Серия любой привычки 7 дней",
    rule: "Самая длинная непрерывная серия отметок привычки ≥ 7",
    category: "habits",
  },
  {
    id: "habit_streak_30",
    title: "Месяц привычки",
    description: "Серия любой привычки 30 дней",
    rule: "Самая длинная непрерывная серия отметок привычки ≥ 30",
    category: "habits",
  },
  {
    id: "project_completed",
    title: "Проект закрыт",
    description: "Завершить хотя бы один проект",
    rule: "Есть проект со статусом completed",
    category: "projects",
  },
  {
    id: "goal_completed",
    title: "Цель достигнута",
    description: "Отметить цель как выполненную",
    rule: "Есть цель со статусом completed",
    category: "goals",
  },
  {
    id: "focus_hours_10",
    title: "10 часов фокуса",
    description: "Накопить 10 часов в таймере/Pomodoro",
    rule: "Сумма durationMinutes сессий kind=focus ≥ 600",
    category: "time",
  },
  {
    id: "focus_hours_50",
    title: "50 часов фокуса",
    description: "Накопить 50 часов фокус-времени",
    rule: "Сумма durationMinutes сессий kind=focus ≥ 3000",
    category: "time",
  },
  {
    id: "journal_7_days",
    title: "Неделя рефлексии",
    description: "7 дневных записей в ежедневнике",
    rule: "Количество DailyEntry ≥ 7",
    category: "journal",
  },
  {
    id: "recurring_series",
    title: "Ритм",
    description: "Создать повторяющуюся задачу",
    rule: "Есть задача с recurrenceRule или repeat",
    category: "tasks",
  },
]

export type AchievementInput = {
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  projects: Project[]
  goals: Goal[]
  sessions: TimeSession[]
  journalEntryCount: number
  today: string
}

function isTaskDone(task: Task): boolean {
  if (task.deletedAt) return false
  if (task.completedAt) return true
  return task.status === "done"
}

function addDaysISO(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

/** Longest consecutive done-day streak for a habit (skipped days break the run). */
function longestHabitStreak(habitId: string, logs: HabitLog[]): number {
  const doneDates = logs
    .filter((log) => log.habitId === habitId && !log.skipped && (log.value === true || Number(log.value) > 0))
    .map((log) => log.date)
    .sort()
  if (doneDates.length === 0) return 0
  let best = 1
  let run = 1
  for (let i = 1; i < doneDates.length; i++) {
    const prev = doneDates[i - 1]!
    const cur = doneDates[i]!
    if (cur === prev) continue
    if (cur === addDaysISO(prev, 1)) {
      run += 1
      if (run > best) best = run
    } else {
      run = 1
    }
  }
  return best
}

function maxHabitStreak(habits: Habit[], habitLogs: HabitLog[]): { value: number; habitTitle?: string } {
  let best = 0
  let title: string | undefined
  for (const habit of habits) {
    if (habit.archived) continue
    const value = longestHabitStreak(habit.id, habitLogs)
    if (value > best) {
      best = value
      title = habit.title
    }
  }
  return { value: best, habitTitle: title }
}

export function evaluateAchievements(input: AchievementInput): AchievementStatus[] {
  const doneTasks = input.tasks.filter(isTaskDone)
  const doneCount = doneTasks.length
  const completedProjects = input.projects.filter((p) => p.status === "completed" && !p.archived)
  const completedGoals = input.goals.filter((g) => g.status === "completed")
  const focusMinutes = input.sessions
    .filter((s) => s.kind === "focus")
    .reduce((sum, s) => sum + (Number.isFinite(s.durationMinutes) ? s.durationMinutes : 0), 0)
  const focusHours = focusMinutes / 60
  const habitBest = maxHabitStreak(input.habits, input.habitLogs)
  const hasRecurring = input.tasks.some((t) => Boolean(t.recurrenceRule || t.repeat))

  const byId: Record<
    AchievementId,
    { progress: number; target: number; unlocked: boolean; detail?: string; unlockedAt?: string }
  > = {
    first_task_done: {
      progress: Math.min(doneCount, 1),
      target: 1,
      unlocked: doneCount >= 1,
      unlockedAt: doneTasks[0]?.completedAt,
      detail: doneCount >= 1 ? `${doneCount} завершено` : undefined,
    },
    tasks_10: { progress: Math.min(doneCount, 10), target: 10, unlocked: doneCount >= 10, detail: `${doneCount} / 10` },
    tasks_50: { progress: Math.min(doneCount, 50), target: 50, unlocked: doneCount >= 50, detail: `${doneCount} / 50` },
    tasks_100: { progress: Math.min(doneCount, 100), target: 100, unlocked: doneCount >= 100, detail: `${doneCount} / 100` },
    habit_streak_7: {
      progress: Math.min(habitBest.value, 7),
      target: 7,
      unlocked: habitBest.value >= 7,
      detail: habitBest.habitTitle ? `${habitBest.habitTitle}: ${habitBest.value} дн.` : `${habitBest.value} дн.`,
    },
    habit_streak_30: {
      progress: Math.min(habitBest.value, 30),
      target: 30,
      unlocked: habitBest.value >= 30,
      detail: habitBest.habitTitle ? `${habitBest.habitTitle}: ${habitBest.value} дн.` : `${habitBest.value} дн.`,
    },
    project_completed: {
      progress: Math.min(completedProjects.length, 1),
      target: 1,
      unlocked: completedProjects.length >= 1,
      detail: completedProjects[0]?.title,
    },
    goal_completed: {
      progress: Math.min(completedGoals.length, 1),
      target: 1,
      unlocked: completedGoals.length >= 1,
      detail: completedGoals[0]?.title,
    },
    focus_hours_10: {
      progress: Math.min(focusHours, 10),
      target: 10,
      unlocked: focusHours >= 10,
      detail: `${focusHours.toFixed(1)} ч`,
    },
    focus_hours_50: {
      progress: Math.min(focusHours, 50),
      target: 50,
      unlocked: focusHours >= 50,
      detail: `${focusHours.toFixed(1)} ч`,
    },
    journal_7_days: {
      progress: Math.min(input.journalEntryCount, 7),
      target: 7,
      unlocked: input.journalEntryCount >= 7,
      detail: `${input.journalEntryCount} записей`,
    },
    recurring_series: {
      progress: hasRecurring ? 1 : 0,
      target: 1,
      unlocked: hasRecurring,
      detail: hasRecurring ? "Есть серия" : undefined,
    },
  }

  return ACHIEVEMENT_DEFINITIONS.map((def) => {
    const status = byId[def.id]
    return {
      ...def,
      unlocked: status.unlocked,
      unlockedAt: status.unlockedAt,
      progress: status.progress,
      target: status.target,
      detail: status.detail,
    }
  })
}

export function achievementSummary(items: AchievementStatus[]): { unlocked: number; total: number } {
  return { unlocked: items.filter((item) => item.unlocked).length, total: items.length }
}
