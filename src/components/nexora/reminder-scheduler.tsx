import { useEffect } from "react"
import { useNexora } from "@/lib/nexora/store"
import { getDueHabitReminders, getDueTaskReminders } from "@/lib/nexora/reminders"
import { isDoneLog, logKey, logMap } from "@/lib/nexora/logic"
import { appendReminderDeliveryKey, buildReminders, getTaskReminderKind, isReminderKindEnabled, reminderDeliveryKey } from "@/lib/nexora/reminders-logic"
import { isoDate } from "@/lib/nexora/dates"
import { replayPendingTaskEvents } from "@/lib/nexora/task-events"

/**
 * Local scheduler that runs while Nexora is open:
 * - due-date automation rules (task.due)
 * - browser notifications for task reminders (when permission granted)
 *
 * A closed browser cannot run this scheduler; reliable closed-app delivery
 * requires a push service and server-side subscription management.
 */
export function ReminderScheduler() {
  useEffect(() => {
    if (typeof window === "undefined") return

    const tick = () => {
      // Retry persisted domain events while the application is open.
      try {
        replayPendingTaskEvents()
      } catch (error) {
        console.error("Nexora pending domain event replay failed:", error)
      }

      // Always evaluate due-date automations while the app is open
      try {
        useNexora.getState().runDueAutomations()
      } catch (error) {
        console.error("Nexora due automations failed:", error)
      }

      // Notifications are optional and require explicit app setting + browser permission.
      const current = useNexora.getState()
      const currentSettings = current.settings
      if (!currentSettings.notificationsEnabled || !("Notification" in window) || Notification.permission !== "granted") {
        return
      }

      const now = Date.now()
      const today = isoDate()
      const suggestionItems = buildReminders({
        today,
        tasks: current.tasks,
        habits: current.habits,
        goals: current.goals,
        projects: current.projects,
        hasJournalToday: current.entries.some((entry) => entry.date === today),
        weekStartsOn: currentSettings.weekStartsOn,
        enabledKinds: currentSettings.reminderPreferences,
      }).slice(0, 8)

      for (const item of suggestionItems) {
        const key = reminderDeliveryKey(today, item.id)
        const latest = useNexora.getState()
        if (latest.settings.deliveredReminderKeys?.includes(key)) continue

        // An explicitly configured task or habit reminder takes precedence over
        // the generic suggestion, avoiding duplicate notifications.
        if (item.kind === "habit_today") {
          const habitId = item.id.slice("habit:".length)
          const habit = latest.habits.find((candidate) => candidate.id === habitId)
          if (habit?.reminderTime) continue
        }
        if (item.kind === "task_due" || item.kind === "task_overdue") {
          const taskId = item.id.slice(item.id.indexOf(":") + 1)
          const task = latest.tasks.find((candidate) => candidate.id === taskId)
          if (task?.reminders?.some((reminder) => reminder.enabled)) continue
        }

        try {
          const notification = new Notification(item.title, {
            body: item.detail || "Напоминание Nexora",
            tag: `nexora-suggestion-${key}`,
          })
          notification.onclick = () => {
            window.focus()
            notification.close()
          }
          const latestSettings = useNexora.getState().settings
          useNexora.getState().updateSettings({
            deliveredReminderKeys: appendReminderDeliveryKey(latestSettings.deliveredReminderKeys, key),
          })
        } catch (error) {
          console.error("Не удалось показать системное напоминание Nexora:", error)
        }
      }

      const dueHabits = getDueHabitReminders(useNexora.getState().habits, now)
      for (const item of dueHabits) {
        const latest = useNexora.getState()
        const currentHabit = latest.habits.find((habit) => habit.id === item.habit.id)
        if (!currentHabit || !currentHabit.reminderTime) continue
        if (!isReminderKindEnabled(latest.settings.reminderPreferences, "habit_today")) continue

        const key = reminderDeliveryKey(today, `habit:${currentHabit.id}`)
        if (latest.settings.deliveredReminderKeys?.includes(key)) continue

        const logs = logMap(latest.habitLogs)
        const log = logs.get(logKey(currentHabit.id, today))
        if (log?.skipped || isDoneLog(currentHabit, log)) continue

        try {
          const notification = new Notification(currentHabit.title, {
            body: "Время выполнить привычку",
            tag: `nexora-habit-reminder-${currentHabit.id}-${today}`,
          })
          notification.onclick = () => {
            window.focus()
            notification.close()
          }
          const latestSettings = useNexora.getState().settings
          useNexora.getState().updateSettings({
            deliveredReminderKeys: appendReminderDeliveryKey(latestSettings.deliveredReminderKeys, key),
          })
        } catch (error) {
          console.error("Не удалось показать напоминание о привычке Nexora:", error)
        }
      }

      const due = getDueTaskReminders(useNexora.getState().tasks, now)

      for (const item of due) {
        const latest = useNexora.getState()
        const currentTask = latest.tasks.find((task) => task.id === item.task.id)
        const currentReminder = currentTask?.reminders?.find((reminder) => reminder.id === item.reminder.id)
        if (!currentTask || !currentReminder || currentReminder.lastTriggeredAt) continue
        if (!isReminderKindEnabled(latest.settings.reminderPreferences, getTaskReminderKind(currentTask, today))) continue

        try {
          const notification = new Notification(currentTask.title, {
            body: currentTask.description?.trim() || "Время заняться задачей",
            tag: `nexora-reminder-${currentTask.id}-${currentReminder.id}`,
          })
          notification.onclick = () => {
            window.focus()
            notification.close()
          }

          const triggeredAt = new Date(now).toISOString()
          const marked = useNexora.getState().markReminderTriggered({
            taskId: currentTask.id,
            reminderId: currentReminder.id,
            scheduledAt: item.scheduledAt,
            triggeredAt,
          })
          if (!marked) notification.close()
        } catch (error) {
          console.error("Не удалось показать напоминание Nexora:", error)
        }
      }
    }

    tick()
    const intervalId = window.setInterval(tick, 15_000)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") tick()
    }
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [])

  return null
}
