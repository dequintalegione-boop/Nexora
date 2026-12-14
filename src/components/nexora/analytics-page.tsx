import { DevelopmentMap } from "./development"
import { useMemo, useState } from "react"
import { format } from "date-fns"
import { ru } from "date-fns/locale"
import { ChevronLeft, ChevronRight, Download } from "lucide-react"
import { addDays, dateTimeLocalDateKey, isoDate, parseISODate, startOfWeek } from "@/lib/nexora/dates"
import {
  isDoneLog,
  isOpenTask,
  isScheduled,
  logKey,
  logMap,
  projectProgress,
  regularity,
  streak,
} from "@/lib/nexora/logic"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import { achievementSummary, evaluateAchievements } from "@/lib/nexora/achievements"
import { buildTimeline, groupTimelineByDay, timelineKindLabel } from "@/lib/nexora/timeline"
import { Card, PageHeader, Meter, Button, Input, Select, Textarea } from "./ui"
import { TimeDistributionCard } from "./time-distribution-card"
import { getAnalyticsPeriodRange, shiftAnalyticsPeriod, type AnalyticsPeriod } from "@/lib/nexora/analytics-period"
import { serializeAnalyticsReportCsv } from "@/lib/nexora/analytics-report"

export function AnalyticsPage() {
  const today = isoDate()
  const weekStartsOn = useNexora((s) => s.settings.weekStartsOn)
  const [period, setPeriod] = useState<AnalyticsPeriod>("week")
  const [periodAnchor, setPeriodAnchor] = useState(today)
  const [customStart, setCustomStart] = useState(() => startOfWeek(today, weekStartsOn))
  const [customEnd, setCustomEnd] = useState(today)

  const tasks = useNexora((s) => s.tasks)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const entries = useNexora((s) => s.entries)
  const projects = useNexora((s) => s.projects)
  const goals = useNexora((s) => s.goals)
  const sessions = useNexora((s) => s.sessions)

  const logs = useMemo(() => logMap(habitLogs), [habitLogs])

  const range = useMemo(
    () => getAnalyticsPeriodRange(period, periodAnchor, weekStartsOn, customStart, customEnd),
    [period, periodAnchor, weekStartsOn, customStart, customEnd],
  )
  const weekAnchor = range.start
  const weekEnd = range.end
  const prevAnchor = range.previousStart
  const periodDays = useMemo(
    () => Array.from({ length: range.days }, (_, i) => addDays(weekAnchor, i)),
    [range.days, weekAnchor],
  )

  const label = weekAnchor === weekEnd
    ? format(parseISODate(weekAnchor), "d MMM yyyy", { locale: ru })
    : format(parseISODate(weekAnchor), "d MMM", { locale: ru }) + " – " +
      format(parseISODate(weekEnd), "d MMM yyyy", { locale: ru })

  const periodTasks = tasks.filter((t) => {
    if (t.archived) return false
    const d = t.dueDate || t.scheduledDate || dateTimeLocalDateKey(t.updatedAt)
    return d && d >= weekAnchor && d <= weekEnd
  })
  const doneTasks = periodTasks.filter((t) => t.status === "done")
  const openTasks = periodTasks.filter((t) => isOpenTask(t))
  const taskRate = periodTasks.length ? Math.round((doneTasks.length / periodTasks.length) * 100) : 0

  const previousTasks = tasks.filter((t) => {
    if (t.archived) return false
    const d = t.dueDate || t.scheduledDate || dateTimeLocalDateKey(t.updatedAt)
    return d && d >= prevAnchor && d <= range.previousEnd
  })
  const prevDone = previousTasks.filter((t) => t.status === "done").length
  const prevRate = previousTasks.length ? Math.round((prevDone / previousTasks.length) * 100) : 0

  const activeHabits = habits.filter((h) => h.active && !h.archived)
  const habitStats = activeHabits.map((h) => {
    let scheduled = 0
    let done = 0
    for (const day of periodDays) {
      if (isScheduled(h, day)) {
        scheduled++
        if (isDoneLog(h, logs.get(logKey(h.id, day)))) done++
      }
    }
    const rate = scheduled ? Math.round((done / scheduled) * 100) : 0
    return {
      habit: h,
      scheduled,
      done,
      rate,
      streak: streak(h, logs, today),
      monthRate: regularity(h, logs, today, 30),
    }
  })
  const avgHabitRate =
    habitStats.length === 0
      ? 0
      : Math.round(habitStats.reduce((s, x) => s + x.rate, 0) / habitStats.length)

  const periodEntries = entries.filter((e) => e.date >= weekAnchor && e.date <= weekEnd)
  const moods = periodEntries.map((e) => e.mood).filter((v): v is number => v != null)
  const energies = periodEntries.map((e) => e.energy).filter((v): v is number => v != null)
  const avgMood = moods.length ? +(moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1) : null
  const avgEnergy = energies.length
    ? +(energies.reduce((a, b) => a + b, 0) / energies.length).toFixed(1)
    : null

  const activeProjects = projects.filter((p) => p.status === "active" && !p.archived)
  const projectStats = activeProjects.map((p) => ({
    project: p,
    progress: projectProgress(p, tasks),
  }))

  const activeGoals = goals.filter((g) => g.status === "active" && !g.archived)

  const periodSessions = sessions.filter((s) => {
    const d = dateTimeLocalDateKey(s.startedAt)
    return d && d >= weekAnchor && d <= weekEnd
  })
  const totalMinutes = periodSessions.reduce((s, x) => s + (x.durationMinutes || 0), 0)

  const timelineNotes = useUI((s) => s.timelineNotes)
  const addTimelineNote = useUI((s) => s.addTimelineNote)
  const removeTimelineNote = useUI((s) => s.removeTimelineNote)
  const [noteTitle, setNoteTitle] = useState("")
  const [noteDetail, setNoteDetail] = useState("")

  const achievements = useMemo(
    () =>
      evaluateAchievements({
        tasks,
        habits,
        habitLogs,
        projects,
        goals,
        sessions,
        journalEntryCount: entries.length,
        today,
      }),
    [tasks, habits, habitLogs, projects, goals, sessions, entries.length, today],
  )
  const achievementStats = achievementSummary(achievements)

  const moodTrend = useMemo(() => {
    if (range.days <= 62) {
      return periodDays.map((day) => {
        const entry = entries.find((item) => item.date === day)
        return {
          key: day,
          label: format(parseISODate(day), period === "week" ? "EEEEE d" : "d MMM", { locale: ru }),
          mood: entry?.mood ?? null,
          energy: entry?.energy ?? null,
        }
      })
    }

    const months: string[] = []
    const first = parseISODate(weekAnchor)
    let cursor = isoDate(new Date(first.getFullYear(), first.getMonth(), 1))
    while (cursor <= weekEnd && months.length < 12) {
      months.push(cursor)
      const current = parseISODate(cursor)
      cursor = isoDate(new Date(current.getFullYear(), current.getMonth() + 1, 1))
    }
    return months.map((month) => {
      const current = parseISODate(month)
      const nextMonth = isoDate(new Date(current.getFullYear(), current.getMonth() + 1, 1))
      const bucketEntries = entries.filter((entry) =>
        entry.date >= month && entry.date < nextMonth && entry.date >= weekAnchor && entry.date <= weekEnd
      )
      const monthMoods = bucketEntries.map((entry) => entry.mood).filter((value): value is number => value != null)
      const monthEnergies = bucketEntries.map((entry) => entry.energy).filter((value): value is number => value != null)
      return {
        key: month,
        label: format(parseISODate(month), "LLL", { locale: ru }),
        mood: monthMoods.length ? +(monthMoods.reduce((sum, value) => sum + value, 0) / monthMoods.length).toFixed(1) : null,
        energy: monthEnergies.length ? +(monthEnergies.reduce((sum, value) => sum + value, 0) / monthEnergies.length).toFixed(1) : null,
      }
    })
  }, [entries, period, periodDays, range.days, weekAnchor, weekEnd])

  const timelineGroups = useMemo(() => {
    const habitTitles = Object.fromEntries(habits.map((h) => [h.id, h.title]))
    const items = buildTimeline({
      tasks,
      projects,
      goals,
      sessions,
      entries,
      habitLogs,
      habitTitles,
      notes: timelineNotes,
      from: weekAnchor,
      to: weekEnd,
      limit: 80,
    })
    return groupTimelineByDay(items)
  }, [tasks, projects, goals, sessions, entries, timelineNotes, habitLogs, habits, weekAnchor, weekEnd])

  const shiftPeriod = (dir: -1 | 1) => {
    const shifted = shiftAnalyticsPeriod(period, periodAnchor, dir, weekStartsOn, customStart, customEnd)
    setPeriodAnchor(shifted.anchorDate)
    if (period === "custom") {
      setCustomStart(shifted.customStart)
      setCustomEnd(shifted.customEnd)
    }
  }

  const changePeriod = (next: AnalyticsPeriod) => {
    setPeriod(next)
    setPeriodAnchor(today)
    if (next === "custom") {
      setCustomStart(startOfWeek(today, weekStartsOn))
      setCustomEnd(today)
    }
  }

  const resetPeriod = () => {
    setPeriodAnchor(today)
    if (period === "custom") {
      setCustomStart(startOfWeek(today, weekStartsOn))
      setCustomEnd(today)
    }
  }

  const exportReport = () => {
    const csv = serializeAnalyticsReportCsv({
      periodLabel: label,
      startDate: weekAnchor,
      endDate: weekEnd,
      taskCount: periodTasks.length,
      doneTaskCount: doneTasks.length,
      taskRate,
      previousTaskRate: prevRate,
      activeHabitCount: activeHabits.length,
      averageHabitRate: avgHabitRate,
      averageMood: avgMood,
      averageEnergy: avgEnergy,
      journalEntryCount: periodEntries.length,
      focusSessionCount: periodSessions.length,
      totalFocusMinutes: totalMinutes,
      tasks: periodTasks.map((task) => ({
        date: task.dueDate || task.scheduledDate || dateTimeLocalDateKey(task.updatedAt) || "",
        title: task.title,
        status: task.status,
        priority: task.priority,
        details: [task.projectId ? "ID проекта: " + task.projectId : "", task.tags?.length ? "Метки: " + task.tags.join(", ") : ""]
          .filter(Boolean)
          .join(" · "),
      })),
      habits: habitStats.map(({ habit, done, scheduled, rate, streak: currentStreak }) => ({
        title: habit.title,
        completed: done,
        scheduled,
        rate,
        streak: currentStreak,
      })),
      journalEntries: periodEntries.map((entry) => ({
        date: entry.date,
        title: "Запись в дневнике",
        mood: entry.mood,
        energy: entry.energy,
        details: [
          entry.notes,
          entry.wins ? "Победы: " + entry.wins : "",
          entry.lessons ? "Выводы: " + entry.lessons : "",
          entry.freeThoughts,
          entry.reflection?.wentWell,
          entry.reflection?.improve,
          entry.reflection?.gratitude,
        ].filter(Boolean).join(" · "),
      })),
      focusSessions: periodSessions.map((session) => ({
        date: dateTimeLocalDateKey(session.startedAt) || session.startedAt,
        title: session.title?.trim() || "Фокус-сессия",
        kind: session.kind,
        durationMinutes: session.durationMinutes,
        details: session.taskId ? "ID задачи: " + session.taskId : "",
      })),
      projects: projectStats.map(({ project, progress }) => ({
        title: project.title,
        status: project.status,
        progress,
      })),
      goals: activeGoals.map((goal) => ({
        title: goal.title,
        status: goal.status,
        progress: goal.progress,
        horizon: goal.horizon,
      })),
    })
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "nexora-analytics-" + weekAnchor + "-" + weekEnd + ".csv"
    link.style.display = "none"
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        kicker="Аналитика"
        title={period === "week" ? "Weekly Review" : "Обзор периода"}
        text="Сравнивайте выполнение задач, привычки, самочувствие и время на любом временном отрезке."
      >
        <div className="flex flex-wrap items-center justify-start gap-2">
          <Select aria-label="Период аналитики" value={period} onChange={(event) => changePeriod(event.target.value as AnalyticsPeriod)}>
            <option value="day">День</option>
            <option value="week">Неделя</option>
            <option value="month">Месяц</option>
            <option value="quarter">Квартал</option>
            <option value="year">Год</option>
            <option value="custom">Свой период</option>
          </Select>
          {period === "custom" && (
            <>
              <Input
                aria-label="Начало периода"
                type="date"
                value={customStart}
                onChange={(event) => {
                  const value = event.target.value
                  setCustomStart(value)
                  if (value && customEnd && customEnd < value) setCustomEnd(value)
                }}
              />
              <Input aria-label="Конец периода" type="date" value={customEnd} min={customStart} onChange={(event) => setCustomEnd(event.target.value)} />
            </>
          )}
          <button type="button" className="icon-btn border border-line" aria-label="Предыдущий период" onClick={() => shiftPeriod(-1)}>
            <ChevronLeft size={18} />
          </button>
          <p className="min-w-36 text-center text-sm font-medium">{label}</p>
          <button type="button" className="icon-btn border border-line" aria-label="Следующий период" onClick={() => shiftPeriod(1)}>
            <ChevronRight size={18} />
          </button>
          <button type="button" className="btn btn-ghost text-sm" onClick={resetPeriod}>
            Текущий
          </button>
          <button type="button" className="btn btn-ghost text-sm" onClick={exportReport}>
            <Download size={15} aria-hidden="true" />
            Экспорт CSV
          </button>
        </div>
      </PageHeader>

      <DevelopmentMap today={today} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-muted">Задачи</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {doneTasks.length}
            <span className="text-base text-muted font-normal"> / {periodTasks.length}</span>
          </p>
          <div className="mt-2"><Meter value={taskRate} /></div>
          <p className="mt-1 text-xs text-muted">
            {taskRate}% · пред. период {prevRate}%
            {taskRate > prevRate ? " ↑" : taskRate < prevRate ? " ↓" : ""}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-muted">Привычки</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{avgHabitRate}%</p>
          <div className="mt-2"><Meter value={avgHabitRate} /></div>
          <p className="mt-1 text-xs text-muted">{activeHabits.length} активных</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-muted">Настроение / Энергия</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {avgMood ?? "—"}
            <span className="text-base text-muted font-normal"> / {avgEnergy ?? "—"}</span>
          </p>
          <p className="mt-2 text-xs text-muted">{periodEntries.length} записей за период</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-muted">Время в фокусе</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {totalMinutes > 0 ? `${Math.round(totalMinutes / 60)}ч ${totalMinutes % 60}м` : "—"}
          </p>
          <p className="mt-2 text-xs text-muted">{periodSessions.length} сессий</p>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="font-semibold mb-3">Привычки за период</h2>
        {habitStats.length === 0 && <p className="text-sm text-muted">Нет активных привычек</p>}
        <div className="space-y-3">
          {habitStats.map(({ habit, done, scheduled, rate, streak: st, monthRate }) => (
            <div key={habit.id} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{habit.title}</span>
                  <span className="text-sm tabular-nums text-muted">
                    {done}/{scheduled} · {rate}%
                  </span>
                </div>
                <div className="mt-1"><Meter value={rate} /></div>
                <p className="mt-0.5 text-xs text-muted">
                  Серия {st} · за 30 дней {monthRate}%
                </p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <h2 className="font-semibold mb-3">Выполненные задачи за период</h2>
          {doneTasks.length === 0 && <p className="text-sm text-muted">Пока пусто</p>}
          <ul className="space-y-1.5">
            {doneTasks.slice(0, 12).map((t) => (
              <li key={t.id} className="text-sm flex items-start gap-2">
                <span className="text-accent mt-0.5">✓</span>
                <span className="truncate">{t.title}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-4">
          <h2 className="font-semibold mb-3">Осталось открытых за период</h2>
          {openTasks.length === 0 && <p className="text-sm text-muted">Всё закрыто 🎉</p>}
          <ul className="space-y-1.5">
            {openTasks.slice(0, 12).map((t) => (
              <li key={t.id} className="text-sm flex items-start gap-2">
                <span className="text-muted mt-0.5">○</span>
                <span className="truncate">{t.title}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <h2 className="font-semibold mb-3">Проекты</h2>
          {projectStats.length === 0 && <p className="text-sm text-muted">Нет активных</p>}
          <div className="space-y-3">
            {projectStats.map(({ project, progress }) => (
              <div key={project.id}>
                <div className="flex justify-between text-sm">
                  <span className="truncate">{project.title}</span>
                  <span className="tabular-nums text-muted">{progress}%</span>
                </div>
                <div className="mt-1"><Meter value={progress} /></div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="font-semibold mb-3">Цели</h2>
          {activeGoals.length === 0 && <p className="text-sm text-muted">Нет активных целей</p>}
          <ul className="space-y-2">
            {activeGoals.map((g) => (
              <li key={g.id} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="truncate">{g.title}</span>
                  <span className="text-muted tabular-nums">{g.progress ?? 0}%</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{range.days > 62 ? "Настроение и энергия по месяцам" : "Настроение и энергия по дням"}</h2>
          <p className="text-xs text-muted">Средние значения за выбранный период</p>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {moodTrend.map((item) => (
            <div key={item.key} className="min-w-0 rounded-xl bg-white/[0.025] px-2 py-2 text-center">
              <p className="mb-1 truncate text-[10px] uppercase text-muted">{item.label}</p>
              <div
                className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-sm font-medium"
                style={{
                  background: item.mood != null
                    ? "color-mix(in oklch, var(--color-accent) " + item.mood * 10 + "%, transparent)"
                    : "var(--color-line, #ffffff10)",
                }}
                title={item.mood == null ? "Нет данных о настроении" : "Настроение: " + item.mood}
              >
                {item.mood ?? "—"}
              </div>
              <p className="mt-1 text-[10px] tabular-nums text-muted" title={item.energy == null ? "Нет данных об энергии" : "Энергия: " + item.energy}>
                Э {item.energy ?? "—"}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <TimeDistributionCard from={weekAnchor} to={weekEnd} title="Распределение времени за период" />

          <h2 className="font-semibold">Временная шкала</h2>
            <p className="mt-0.5 text-xs text-muted">
              События выбранного периода из задач, проектов, фокуса, дневника и привычек
            </p>
          </div>
        </div>
        
      <Card className="space-y-3 p-4">
        <h2 className="text-[15px] font-medium">Заметка на шкале</h2>
        <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Событие или решение…" />
        <Textarea value={noteDetail} onChange={(e) => setNoteDetail(e.target.value)} rows={2} placeholder="Подробности (необязательно)" />
        <Button
          size="sm"
          onClick={() => {
            const title = noteTitle.trim()
            if (!title) return
            addTimelineNote({ at: new Date().toISOString(), title, detail: noteDetail.trim() || undefined })
            setNoteTitle("")
            setNoteDetail("")
          }}
        >
          Добавить на шкалу
        </Button>
      </Card>
{timelineGroups.length === 0 ? (
          <p className="text-sm text-muted">За выбранный период событий пока нет</p>
        ) : (
          <div className="space-y-4">
            {timelineGroups.map((group) => (
              <div key={group.day}>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                  {format(parseISODate(group.day), "d MMMM, EEEE", { locale: ru })}
                </p>
                <ul className="space-y-2 border-l border-white/10 pl-3">
                  {group.items.map((item) => (
                    <li key={item.id} className="relative">
                      <span className="absolute -left-[17px] top-1.5 h-2 w-2 rounded-full bg-[var(--color-accent)]" />
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                          {timelineKindLabel(item.kind)}
                        </span>
                        <span className="text-sm font-medium">{item.title}</span>
                        {item.detail && <span className="text-xs text-muted">{item.detail}</span>}
                        {item.entityType === "timeline_note" && item.entityId && (
                          <button
                            type="button"
                            onClick={() => removeTimelineNote(item.entityId!)}
                            className="text-[11px] text-white/35 underline-offset-2 hover:text-white/70 hover:underline"
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-semibold">Достижения</h2>
            <p className="mt-0.5 text-xs text-muted">
              Прозрачные награды по фактическим данным · открыто {achievementStats.unlocked} из {achievementStats.total}
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {achievements.map((item) => (
            <div
              key={item.id}
              className={
                "rounded-xl border p-3 " +
                (item.unlocked
                  ? "border-[color-mix(in_srgb,var(--color-accent)_40%,transparent)] bg-[var(--color-accent-soft)]"
                  : "border-white/10 bg-white/[0.02] opacity-80")
              }
              title={item.rule}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{item.unlocked ? "✓ " : ""}{item.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{item.description}</p>
                </div>
                <span className="text-xs tabular-nums text-muted">
                  {item.unlocked ? "открыто" : `${Math.round(item.progress)}/${item.target}`}
                </span>
              </div>
              {!item.unlocked && (
                <div className="mt-2">
                  <Meter value={item.target > 0 ? Math.round((item.progress / item.target) * 100) : 0} />
                </div>
              )}
              {item.detail && <p className="mt-1.5 text-[11px] text-muted">{item.detail}</p>}
              <p className="mt-1 text-[10px] text-white/35">Правило: {item.rule}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
