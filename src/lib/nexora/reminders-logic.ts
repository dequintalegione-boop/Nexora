/**
 * Reminder suggestions (PRODUCT_SPECIFICATION §14).
 * Pure rules over local data — browser Notification is optional at the UI layer.
 */
import type { Goal, Habit, Project, ReminderKind, Task } from "./types"
export type { ReminderKind } from "./types"

function isGoalOverdue(goal: Goal, today: string): boolean {
  if (goal.archived || goal.status !== "active") return false
  if (!goal.targetDate) return false
  return goal.targetDate.slice(0, 10) < today.slice(0, 10)
}

export type ReminderItem = {
  id: string
  kind: ReminderKind
  title: string
  detail?: string
  href?: string
  /** Higher = more urgent */
  urgency: number
}

function weekday(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
}

export type ReminderInput = {
  today: string
  tasks: Task[]
  habits: Habit[]
  goals: Goal[]
  projects: Project[]
  /** Whether a journal entry exists for today. */
  hasJournalToday: boolean
  /** ISO weekday of week start (0=Sun, 1=Mon). */
  weekStartsOn?: 0 | 1
  /** Missing category keys default to enabled for compatibility with existing profiles. */
  enabledKinds?: Partial<Record<ReminderKind, boolean>>
}

export function buildReminders(input: ReminderInput): ReminderItem[] {
  const { today, tasks, habits, goals, projects, hasJournalToday, weekStartsOn = 1 } = input
  const items: ReminderItem[] = []

  for (const task of tasks) {
    if (task.archived || task.deletedAt || task.status === "done" || task.status === "cancelled") continue
    const due = task.dueDate?.slice(0, 10)
    if (!due) continue
    if (due < today) {
      items.push({
        id: `overdue:${task.id}`,
        kind: "task_overdue",
        title: task.title,
        detail: `Просрочена с ${due}`,
        href: "/tasks",
        urgency: 90,
      })
    } else if (due === today) {
      items.push({
        id: `due:${task.id}`,
        kind: "task_due",
        title: task.title,
        detail: "Срок сегодня",
        href: "/tasks",
        urgency: 70,
      })
    }
  }

  for (const habit of habits) {
    if (!habit.active || habit.archived) continue
    if (!habit.schedule.days.includes(weekday(today))) continue
    items.push({
      id: `habit:${habit.id}`,
      kind: "habit_today",
      title: habit.title,
      detail: "Привычка на сегодня",
      href: "/habits",
      urgency: 40,
    })
  }

  if (!hasJournalToday) {
    items.push({
      id: "journal:today",
      kind: "journal_empty",
      title: "Заполнить ежедневник",
      detail: "Ещё нет записи за сегодня",
      href: "/journal",
      urgency: 35,
    })
  }

  // Weekly review: on the day before weekStartsOn (Sunday if week starts Monday)
  const reviewWeekday = weekStartsOn === 1 ? 0 : 6
  if (weekday(today) === reviewWeekday) {
    items.push({
      id: "weekly:review",
      kind: "weekly_review",
      title: "Недельный обзор",
      detail: "Подвести итоги недели",
      href: "/analytics",
      urgency: 50,
    })
  }

  for (const goal of goals) {
    if (goal.archived || goal.status !== "active") continue
    if (isGoalOverdue(goal, today)) {
      items.push({
        id: `goal:${goal.id}`,
        kind: "goal_review",
        title: goal.title,
        detail: "Цель просрочена — зафиксировать итог",
        href: "/goals",
        urgency: 60,
      })
    }
  }

  for (const project of projects) {
    if (project.archived || project.status !== "active") continue
    const updated = (project.updatedAt || project.createdAt || "").slice(0, 10)
    if (updated && updated < today) {
      // lightweight stale signal: >14 days handled elsewhere; here surface on_hold candidates only via low urgency if very old
      const idle = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${updated}T00:00:00Z`)
      if (idle > 14 * 86_400_000) {
        items.push({
          id: `project:${project.id}`,
          kind: "project_stale",
          title: project.title,
          detail: "Проект давно без обновлений",
          href: "/projects",
          urgency: 30,
        })
      }
    }
  }

  const enabledItems = items.filter((item) => isReminderKindEnabled(input.enabledKinds, item.kind))
  enabledItems.sort((a, b) => b.urgency - a.urgency || a.title.localeCompare(b.title, "ru"))
  return enabledItems
}

export const REMINDER_KIND_LABEL: Record<ReminderKind, string> = {
  task_due: "Срок задачи",
  task_overdue: "Просрочка",
  habit_today: "Привычка",
  journal_empty: "Ежедневник",
  weekly_review: "Обзор",
  goal_review: "Цель",
  project_stale: "Проект",
}


/** Stable per-day key for a local suggestion notification. */
export function reminderDeliveryKey(day: string, reminderId: string): string {
  return `${day.slice(0, 10)}:${reminderId}`
}

/** Keep a bounded, duplicate-free notification delivery ledger. */
export function appendReminderDeliveryKey(
  keys: string[] | undefined,
  key: string,
  limit = 500,
): string[] {
  const max = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 500
  return [...(keys ?? []).filter((item) => item !== key), key].slice(-max)
}


/** Missing preferences default to enabled for profiles created before category settings. */
export function isReminderKindEnabled(
  preferences: Partial<Record<ReminderKind, boolean>> | undefined,
  kind: ReminderKind,
): boolean {
  return preferences?.[kind] !== false
}

/** Route explicit task reminders into the due or overdue category. */
export function getTaskReminderKind(task: Task, today: string): "task_due" | "task_overdue" {
  return task.dueDate && task.dueDate.slice(0, 10) < today ? "task_overdue" : "task_due"
}
