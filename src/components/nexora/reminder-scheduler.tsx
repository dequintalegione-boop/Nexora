import { useEffect } from "react"
import { useNexora } from "@/lib/nexora/store"
import { getDueHabitReminders, getDueTaskReminders } from "@/lib/nexora/reminders"
import { isDoneLog, logKey, logMap } from "@/lib/nexora/logic"
import { appendReminderDeliveryKey, buildReminders, getTaskReminderKind, isReminderKindEnabled, reminderDeliveryKey } from "@/lib/nexora/reminders-logic"
import { getNextPomodoroPhase, notifyPomodoroPhaseEnd } from "@/lib/nexora/pomodoro"
import { isoDate } from "@/lib/nexora/dates"
import { canShowSystemNotifications, showSystemNotification } from "@/lib/nexora/system-notifications"
import { replayPendingTaskEvents } from "@/lib/nexora/task-events"

let notificationRun: Promise<void> | undefined

/**
 * Local scheduler that runs while Nexora is open:
 * - due-date automation rules (task.due)
 * - browser notifications for task reminders (when permission granted)
 *
 * A closed browser cannot run this scheduler; reliable closed-app delivery
 * requires a push service and server-side subscription management.
 */
export function ReminderScheduler() {
  const activeTimer = useNexora((state) => state.activeTimer)

  useEffect(() => {
    const phase = activeTimer?.pomodoro
    if (!activeTimer || !phase || activeTimer.pausedAt) return
    const endsAt = Date.parse(activeTimer.startedAt) + phase.phaseDurationMs - (activeTimer.accumulatedMs ?? 0)
    if (!Number.isFinite(endsAt)) return

    const finish = () => {
      const current = useNexora.getState()
      if (current.activeTimer !== activeTimer) return
      const remaining = endsAt - Date.now()
      if (remaining > 0) {
        timer = window.setTimeout(finish, remaining)
        return
      }
      const next = getNextPomodoroPhase(phase.phase, phase.completedFocusCycles, phase.cyclesBeforeLongBreak)
      current.advancePomodoro()
      notifyPomodoroPhaseEnd(phase.phase, next.phase, current.settings.pomodoro)
    }
    let timer = window.setTimeout(finish, Math.max(0, endsAt - Date.now()))
    const onVisible = () => {
      if (!document.hidden && Date.now() >= endsAt) finish()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [activeTimer])

  useEffect(() => {
    if (typeof window === "undefined") return

    const tick = async () => {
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
      if (!currentSettings.notificationsEnabled || !canShowSystemNotifications()) {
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
          const shown = await showSystemNotification(item.title, {
            body: item.detail || "Напоминание Nexora",
            tag: `nexora-suggestion-${key}`,
          })
          if (!shown) continue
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
          const shown = await showSystemNotification(currentHabit.title, {
            body: "Время выполнить привычку",
            tag: `nexora-habit-reminder-${currentHabit.id}-${today}`,
          })
          if (!shown) continue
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
          const shown = await showSystemNotification(currentTask.title, {
            body: currentTask.description?.trim() || "Время заняться задачей",
            tag: `nexora-reminder-${currentTask.id}-${currentReminder.id}`,
          })
          if (!shown) continue

          const triggeredAt = new Date(now).toISOString()
          useNexora.getState().markReminderTriggered({
            taskId: currentTask.id,
            reminderId: currentReminder.id,
            scheduledAt: item.scheduledAt,
            triggeredAt,
          })
        } catch (error) {
          console.error("Не удалось показать напоминание Nexora:", error)
        }
      }
    }

    const run = () => {
      if (notificationRun) return
      notificationRun = tick().catch((error: unknown) => {
        console.error("Не удалось обработать напоминания Nexora:", error)
      }).finally(() => { notificationRun = undefined })
    }
    run()
    const intervalId = window.setInterval(run, 15_000)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") run()
    }
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [])

  return null
}
