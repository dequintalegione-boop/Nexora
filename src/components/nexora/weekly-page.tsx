import { useMemo, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { addDays, isoDate } from "@/lib/nexora/dates"
import {
  buildWeeklyPlan,
  buildWeeklyReview,
  formatMinutes,
  weekBounds,
} from "@/lib/nexora/weekly-plan"
import { Button, Card, Meter } from "./ui"

const DAY_LABELS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"]

function weekdayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  const wd = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
  return DAY_LABELS[wd] ?? ""
}

export function WeeklyPage() {
  const navigate = useNavigate()
  const weekStartsOn = useNexora((s) => s.settings.weekStartsOn)
  const tasks = useNexora((s) => s.tasks)
  const projects = useNexora((s) => s.projects)
  const goals = useNexora((s) => s.goals)
  const directions = useNexora((s) => s.directions)
  const sessions = useNexora((s) => s.sessions)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const entries = useNexora((s) => s.entries)

  const [anchor, setAnchor] = useState(isoDate())
  const [tab, setTab] = useState<"plan" | "review">("plan")

  const plan = useMemo(
    () =>
      buildWeeklyPlan({
        anchorDate: anchor,
        weekStartsOn,
        tasks,
        projects,
        goals,
        directions,
        sessions,
      }),
    [anchor, weekStartsOn, tasks, projects, goals, directions, sessions],
  )

  const review = useMemo(
    () =>
      buildWeeklyReview({
        anchorDate: anchor,
        weekStartsOn,
        tasks,
        habits,
        habitLogs,
        entries,
        sessions,
        goals,
      }),
    [anchor, weekStartsOn, tasks, habits, habitLogs, entries, sessions, goals],
  )

  const bounds = weekBounds(anchor, weekStartsOn)
  const loadRatio =
    plan.availableMinutesHint > 0
      ? Math.min(100, Math.round((plan.plannedMinutes / plan.availableMinutesHint) * 100))
      : 0

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Неделя</h1>
          <p className="mt-1 text-sm text-muted">
            {bounds.start} — {bounds.end} · планирование и обзор по факту
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAnchor(addDays(bounds.start, -7))}>
            ← Пред.
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAnchor(isoDate())}>
            Текущая
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAnchor(addDays(bounds.start, 7))}>
            След. →
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "plan" ? "default" : "ghost"} onClick={() => setTab("plan")}>
          План
        </Button>
        <Button size="sm" variant={tab === "review" ? "default" : "ghost"} onClick={() => setTab("review")}>
          Weekly Review
        </Button>
      </div>

      {tab === "plan" ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Оценка плана</p>
              <p className="text-lg font-medium">{formatMinutes(plan.plannedMinutes)}</p>
              <p className="text-xs text-muted">из ~{formatMinutes(plan.availableMinutesHint)} ёмкости</p>
              <Meter value={loadRatio} />
            </Card>
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Дедлайны недели</p>
              <p className="text-lg font-medium">{plan.deadlines.length}</p>
              <p className="text-xs text-muted">открытых с due в периоде</p>
            </Card>
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Без даты</p>
              <p className="text-lg font-medium">{plan.unscheduledOpen.length}</p>
              <p className="text-xs text-muted">открытых задач — разложите по дням</p>
            </Card>
          </div>

          <Card className="space-y-3 p-4">
            <h2 className="text-[15px] font-medium">Распределение по дням</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
              {plan.byDay.map((day) => (
                <div key={day.date} className="rounded-xl border border-white/10 p-2">
                  <p className="text-xs font-medium uppercase text-white/50">
                    {weekdayLabel(day.date)} · {day.date.slice(8)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {day.tasks.length} задач · {formatMinutes(day.estimatedMinutes)}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {day.tasks.slice(0, 4).map((t) => (
                      <li key={t.id} className="truncate text-xs text-white/80">
                        {t.title}
                      </li>
                    ))}
                    {day.tasks.length > 4 && (
                      <li className="text-[10px] text-muted">+{day.tasks.length - 4}</li>
                    )}
                  </ul>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-3 p-4">
              <h2 className="text-[15px] font-medium">Приоритетные проекты</h2>
              {plan.priorityProjects.length === 0 ? (
                <p className="text-sm text-muted">Нет активных проектов</p>
              ) : (
                <ul className="space-y-2">
                  {plan.priorityProjects.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/[0.05]"
                        onClick={() => void navigate({ to: "/projects" })}
                      >
                        {p.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="text-[15px] font-medium">Направления и недельные цели</h2>
              {plan.focusDirections.length > 0 && (
                <ul className="mb-3 space-y-1">
                  {plan.focusDirections.slice(0, 5).map(({ direction, taskCount, projectCount }) => (
                    <li key={direction.id} className="flex justify-between text-sm">
                      <span>{direction.title}</span>
                      <span className="text-xs text-muted">
                        {taskCount} зад. · {projectCount} пр.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {plan.weeklyGoals.length === 0 ? (
                <p className="text-sm text-muted">Нет активных недельных целей</p>
              ) : (
                <ul className="space-y-2">
                  {plan.weeklyGoals.map((g) => (
                    <li key={g.id} className="text-sm">
                      <span className="font-medium">{g.title}</span>
                      <span className="ml-2 text-xs text-muted">{g.progress}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {plan.deadlines.length > 0 && (
            <Card className="space-y-2 p-4">
              <h2 className="text-[15px] font-medium">Дедлайны</h2>
              <ul className="space-y-1">
                {plan.deadlines.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{t.title}</span>
                    <span className="shrink-0 text-xs text-muted">{t.dueDate}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Выполнение плана</p>
              <p className="text-2xl font-semibold">{review.completionRate}%</p>
              <p className="text-xs text-muted">
                {review.completedCount} / {review.plannedCount} задач
              </p>
              <Meter value={review.completionRate} />
            </Card>
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Время сессий</p>
              <p className="text-2xl font-semibold">{formatMinutes(review.sessionMinutes)}</p>
            </Card>
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Настроение ср.</p>
              <p className="text-2xl font-semibold">{review.moodAvg ?? "—"}</p>
            </Card>
            <Card className="space-y-2 p-4">
              <p className="text-xs text-muted">Энергия ср.</p>
              <p className="text-2xl font-semibold">{review.energyAvg ?? "—"}</p>
            </Card>
          </div>

          <Card className="space-y-3 p-4">
            <h2 className="text-[15px] font-medium">Привычки за неделю</h2>
            {review.habitStats.length === 0 ? (
              <p className="text-sm text-muted">Нет данных по привычкам</p>
            ) : (
              <ul className="space-y-2">
                {review.habitStats.map((h) => (
                  <li key={h.habitId} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>{h.title}</span>
                      <span className="text-xs text-muted">
                        {h.done}/{h.expected} · {h.rate}%
                      </span>
                    </div>
                    <Meter value={h.rate} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-2 p-4">
              <h2 className="text-[15px] font-medium">Осталось с плана</h2>
              {review.remainingTaskIds.length === 0 ? (
                <p className="text-sm text-muted">Все запланированные закрыты</p>
              ) : (
                <ul className="space-y-1">
                  {review.remainingTaskIds.slice(0, 12).map((id) => {
                    const t = tasks.find((x) => x.id === id)
                    return (
                      <li key={id} className="truncate text-sm">
                        {t?.title ?? id}
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
            <Card className="space-y-2 p-4">
              <h2 className="text-[15px] font-medium">Цели в фокусе</h2>
              {review.goalsTouched.length === 0 ? (
                <p className="text-sm text-muted">Нет затронутых целей</p>
              ) : (
                <ul className="space-y-1">
                  {review.goalsTouched.map((g) => (
                    <li key={g.id} className="text-sm">
                      {g.title}{" "}
                      <span className="text-xs text-muted">
                        {g.status} · {g.progress}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {review.notes.length > 0 && (
            <Card className="space-y-2 p-4">
              <h2 className="text-[15px] font-medium">Выводы на следующую неделю</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-white/80">
                {review.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
