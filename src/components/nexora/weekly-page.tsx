import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { addDays, isoDate } from "@/lib/nexora/dates"
import {
  buildWeeklyPlan,
  buildWeeklyReview,
  formatMinutes,
  formatWeeklyOutcomes,
  parseWeeklyOutcomes,
  weekBounds,
} from "@/lib/nexora/weekly-plan"
import { Button, Card, Input, Meter, Select, Textarea } from "./ui"

const DAY_LABELS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"]

function weekdayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  const wd = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()
  return DAY_LABELS[wd] ?? ""
}

export function WeeklyPage() {
  const navigate = useNavigate()
  const settings = useNexora((s) => s.settings)
  const hydrated = useNexora((s) => s.hydrated)
  const weekStartsOn = settings.weekStartsOn
  const updateSettings = useNexora((s) => s.updateSettings)
  const updateTask = useNexora((s) => s.updateTask)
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
  const [focusDirectionIds, setFocusDirectionIds] = useState<string[]>([])
  const [priorityProjectIds, setPriorityProjectIds] = useState<string[]>([])
  const [mainOutcomesText, setMainOutcomesText] = useState("")
  const [availableMinutesText, setAvailableMinutesText] = useState("1200")
  const [planSaveError, setPlanSaveError] = useState("")
  const [planSaveMessage, setPlanSaveMessage] = useState("")
  const [loadedWeekStart, setLoadedWeekStart] = useState<string | null>(null)

  const bounds = weekBounds(anchor, weekStartsOn)
  const savedWeekPreferences = settings.weeklyPlans?.find((item) => item.weekStartDate === bounds.start)

  useEffect(() => {
    if (!hydrated || loadedWeekStart === bounds.start) return
    setFocusDirectionIds(savedWeekPreferences?.focusDirectionIds ?? [])
    setPriorityProjectIds(savedWeekPreferences?.priorityProjectIds ?? [])
    setMainOutcomesText(formatWeeklyOutcomes(savedWeekPreferences?.mainOutcomes ?? []))
    setAvailableMinutesText(String(savedWeekPreferences?.availableMinutesPerWeek ?? 1200))
    setPlanSaveError("")
    setPlanSaveMessage("")
    setLoadedWeekStart(bounds.start)
  }, [hydrated, bounds.start, savedWeekPreferences, loadedWeekStart])

  const availableMinutesValue = Number(availableMinutesText)
  const normalizedAvailableMinutes = Number.isFinite(availableMinutesValue)
    ? Math.max(0, Math.min(10_080, Math.round(availableMinutesValue)))
    : 0

  const toggleId = (values: string[], setter: (next: string[]) => void, id: string) => {
    setter(values.includes(id) ? values.filter((value) => value !== id) : [...values, id])
    setPlanSaveMessage("")
  }

  const saveWeekPreferences = () => {
    if (!Number.isFinite(availableMinutesValue) || availableMinutesValue < 0 || availableMinutesValue > 10_080) {
      setPlanSaveError("Доступное время должно быть от 0 до 10 080 минут за неделю.")
      setPlanSaveMessage("")
      return
    }

    const record = {
      weekStartDate: bounds.start,
      focusDirectionIds: [...new Set(focusDirectionIds)].filter((id) => directions.some((direction) => direction.id === id)),
      priorityProjectIds: [...new Set(priorityProjectIds)].filter((id) => projects.some((project) => project.id === id && !project.archived && project.status === "active")),
      mainOutcomes: parseWeeklyOutcomes(mainOutcomesText),
      availableMinutesPerWeek: Math.round(availableMinutesValue),
      updatedAt: new Date().toISOString(),
    }
    const weeklyPlans = [
      ...(settings.weeklyPlans ?? []).filter((item) => item.weekStartDate !== bounds.start),
      record,
    ].sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate))
    updateSettings({ weeklyPlans })
    setPlanSaveError("")
    setPlanSaveMessage("План недели сохранён.")
  }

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
        availableMinutesPerWeek: normalizedAvailableMinutes,
      }),
    [anchor, weekStartsOn, tasks, projects, goals, directions, sessions, normalizedAvailableMinutes],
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

  const selectedPriorityProjects = priorityProjectIds
    .map((id) => projects.find((project) => project.id === id && !project.archived && project.status === "active"))
    .filter((project): project is (typeof projects)[number] => Boolean(project))
  const priorityProjects = selectedPriorityProjects.length > 0 ? selectedPriorityProjects : plan.priorityProjects

  const selectedFocusDirections = focusDirectionIds.map((id) => {
    const direction = directions.find((item) => item.id === id)
    if (!direction) return null
    const activity = plan.focusDirections.find((item) => item.direction.id === id)
    return {
      direction,
      taskCount: activity?.taskCount ?? 0,
      projectCount: activity?.projectCount ?? 0,
    }
  }).filter((item): item is NonNullable<typeof item> => Boolean(item))
  const focusDirections = selectedFocusDirections.length > 0 ? selectedFocusDirections : plan.focusDirections
  const mainOutcomes = parseWeeklyOutcomes(mainOutcomesText)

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
        <Button size="sm" variant={tab === "plan" ? "primary" : "ghost"} onClick={() => setTab("plan")}>
          План
        </Button>
        <Button size="sm" variant={tab === "review" ? "primary" : "ghost"} onClick={() => setTab("review")}>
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

          <Card className="space-y-4 p-4">
            <div>
              <h2 className="text-[15px] font-medium">Фокус и ориентиры недели</h2>
              <p className="mt-1 text-xs text-muted">Сохраняются отдельно для каждой недели и входят в резервную копию профиля.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted">Главные направления</h3>
                {directions.length === 0 ? (
                  <p className="text-sm text-muted">Сначала создайте направление.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {directions.map((direction) => (
                      <label key={direction.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={focusDirectionIds.includes(direction.id)}
                          onChange={() => toggleId(focusDirectionIds, setFocusDirectionIds, direction.id)}
                        />
                        <span>{direction.title}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted">Приоритетные проекты</h3>
                {projects.filter((project) => !project.archived && project.status === "active").length === 0 ? (
                  <p className="text-sm text-muted">Нет активных проектов.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {projects.filter((project) => !project.archived && project.status === "active").map((project) => (
                      <label key={project.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={priorityProjectIds.includes(project.id)}
                          onChange={() => toggleId(priorityProjectIds, setPriorityProjectIds, project.id)}
                        />
                        <span>{project.title}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted" htmlFor="weekly-main-outcomes">Главные результаты недели</label>
                <Textarea
                  id="weekly-main-outcomes"
                  value={mainOutcomesText}
                  onChange={(event) => {
                    setMainOutcomesText(event.target.value)
                    setPlanSaveMessage("")
                  }}
                  rows={4}
                  placeholder={"Запишите по одному результату на строку"}
                />
                <p className="text-[11px] text-muted">До 12 ориентиров. Это ваши намерения на неделю, а не новые задачи.</p>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted" htmlFor="weekly-capacity">Доступное время на неделю, минут</label>
                <Input
                  id="weekly-capacity"
                  type="number"
                  min={0}
                  max={10080}
                  step={30}
                  value={availableMinutesText}
                  onChange={(event) => {
                    setAvailableMinutesText(event.target.value)
                    setPlanSaveMessage("")
                  }}
                />
                <p className="text-[11px] text-muted">Прогноз нагрузки сравнивается с этим лимитом. По умолчанию — 1 200 минут (20 часов).</p>
              </div>
            </div>
            {planSaveError && <p role="alert" className="text-xs text-red-400">{planSaveError}</p>}
            {planSaveMessage && <p role="status" className="text-xs text-emerald-300">{planSaveMessage}</p>}
            <div className="flex justify-end">
              <Button size="sm" onClick={saveWeekPreferences}>Сохранить фокус недели</Button>
            </div>
          </Card>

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
                      <li key={t.id} className="truncate text-xs text-white/80" title={t.title}>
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
              {priorityProjects.length === 0 ? (
                <p className="text-sm text-muted">Нет активных проектов</p>
              ) : (
                <ul className="space-y-2">
                  {priorityProjects.map((p) => (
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
              {focusDirections.length > 0 && (
                <ul className="mb-3 space-y-1">
                  {focusDirections.slice(0, 5).map(({ direction, taskCount, projectCount }) => (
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

          {plan.unscheduledOpen.length > 0 && (
            <Card className="space-y-3 p-4">
              <div>
                <h2 className="text-[15px] font-medium">Распределить задачи без даты</h2>
                <p className="mt-1 text-xs text-muted">Выберите день — задача сразу появится в недельном расписании и календаре.</p>
              </div>
              <ul className="space-y-2">
                {plan.unscheduledOpen.map((task) => (
                  <li key={task.id} className="flex flex-col gap-2 rounded-lg border border-white/10 p-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm">{task.title}</p>
                      <p className="text-[11px] text-muted">
                        {task.estimatedMinutes ? `Оценка: ${formatMinutes(task.estimatedMinutes)}` : "Без оценки времени"}
                      </p>
                    </div>
                    <Select
                      value=""
                      onChange={(event) => updateTask(task.id, { scheduledDate: event.target.value })}
                      className="w-full sm:w-48"
                    >
                      <option value="" disabled>Назначить день…</option>
                      {bounds.days.map((day) => (
                        <option key={day} value={day}>{weekdayLabel(day)} · {day.slice(8)}</option>
                      ))}
                    </Select>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {mainOutcomes.length > 0 && (
            <Card className="space-y-2 p-4">
              <h2 className="text-[15px] font-medium">Главные результаты недели</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {mainOutcomes.map((outcome, index) => <li key={`${index}-${outcome}`}>{outcome}</li>)}
              </ul>
            </Card>
          )}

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
