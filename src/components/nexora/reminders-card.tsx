import { useMemo } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { buildReminders, REMINDER_KIND_LABEL } from "@/lib/nexora/reminders-logic"
import { Card } from "./ui"

export function RemindersCard({ limit = 8 }: { limit?: number }) {
  const navigate = useNavigate()
  const today = isoDate()
  const tasks = useNexora((s) => s.tasks)
  const habits = useNexora((s) => s.habits)
  const goals = useNexora((s) => s.goals)
  const projects = useNexora((s) => s.projects)
  const entries = useNexora((s) => s.entries)
  const settings = useNexora((s) => s.settings)
  const weekStartsOn = settings.weekStartsOn

  const items = useMemo(
    () =>
      buildReminders({
        today,
        tasks,
        habits,
        goals,
        projects,
        hasJournalToday: entries.some((e) => e.date === today),
        weekStartsOn,
        enabledKinds: settings.reminderPreferences,
      }).slice(0, limit),
    [today, tasks, habits, goals, projects, entries, weekStartsOn, settings.reminderPreferences, limit],
  )

  return (
    <Card className="space-y-3 p-4 md:p-5">
      <div>
        <h2 className="text-[15px] font-medium tracking-tight">Напоминания</h2>
        <p className="mt-0.5 text-xs text-white/40">По срокам, привычкам, целям и обзору</p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted">На сегодня срочных напоминаний нет</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="flex w-full items-start justify-between gap-2 rounded-xl px-2 py-2 text-left hover:bg-white/[0.045]"
                onClick={() => item.href && void navigate({ to: item.href as "/" })}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.title}</p>
                  {item.detail && <p className="text-xs text-muted">{item.detail}</p>}
                </div>
                <span className="shrink-0 text-[10px] uppercase tracking-wide text-white/35">
                  {REMINDER_KIND_LABEL[item.kind]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
