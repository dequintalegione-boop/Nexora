import { FocusDay, DevelopmentMap } from "./development"
import { focusCandidate, fitsBudget } from "@/lib/nexora/development"
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react"
import { endOfWeek, format, startOfWeek } from "date-fns"
import { ru } from "date-fns/locale"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import { WIDGETS } from "@/lib/nexora/copy"
import { moveDashboardWidget, normalizeDashboardWidgetOrder } from "@/lib/nexora/dashboard-layout"
import { greeting, isoDate, parseISODate } from "@/lib/nexora/dates"
import { useDayProgress } from "@/lib/nexora/day-progress"
import { isDoneLog, isScheduled, isTodayTask, logKey, logMap, projectProgress } from "@/lib/nexora/logic"
import { pickNextAction } from "@/lib/nexora/next-action"
import { weightsFromSettings } from "./productivity-settings"
import { cn } from "@/lib/cn"
import { IconCheck, IconSparkle } from "./icons"
import { Button, Card, Input, Meter, Ring } from "./ui"
import { RemindersCard } from "./reminders-card"

function CardTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactElement }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-medium tracking-tight">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-white/40">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

export function Dashboard() {
  const tasks = useNexora((s) => s.tasks)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const entries = useNexora((s) => s.entries)
  const projects = useNexora((s) => s.projects)
  const settings = useNexora((s) => s.settings)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const setHabitValue = useNexora((s) => s.setHabitValue)
  const clearHabitLog = useNexora((s) => s.clearHabitLog)
  const addTask = useNexora((s) => s.addTask)
  const toggleWidget = useNexora((s) => s.toggleWidget)
  const updateSettings = useNexora((s) => s.updateSettings)
  const setWidgetSpan = useNexora((s) => s.setWidgetSpan)
  const applyDashboardLayout = useNexora((s) => s.applyDashboardLayout)
  const saveDashboardLayout = useNexora((s) => s.saveDashboardLayout)
  const resetDashboardLayout = useNexora((s) => s.resetDashboardLayout)
  const setTaskId = useUI((s) => s.setTaskId)
  const { done, total, progress, todayOpen } = useDayProgress()

  const [clockNow, setClockNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 1_000)
    return () => window.clearInterval(timer)
  }, [])
  const clockLabel = clockNow.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  const today = isoDate()
  const [skipIds, setSkipIds] = useState<string[]>([])
  const focus = settings.dailyFocus?.date === today ? settings.dailyFocus : undefined
  const minutes = focus?.minutes
  const [capture, setCapture] = useState("")
  const quickTaskWidget = new URLSearchParams(window.location.search).get("widget") === "quick-task"
  const captureInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (quickTaskWidget) captureInput.current?.focus()
  }, [quickTaskWidget])
  const [editing, setEditing] = useState(false)
  const [layoutName, setLayoutName] = useState("")
  const [draggedWidgetId, setDraggedWidgetId] = useState<string | null>(null)

  const logs = useMemo(() => logMap(habitLogs), [habitLogs])
  const entry = entries.find((e) => e.date === today)
  const habitsToday = habits.filter((h) => isScheduled(h, today))
  const habitsDone = habitsToday.filter((h) => isDoneLog(h, logs.get(logKey(h.id, today)))).length
  const nextActionWeights = useNexora((s) => s.settings.nextActionWeights)
  const suggestion = pickNextAction(tasks, today, {
    weights: weightsFromSettings(nextActionWeights),
    minutes,
    energy: entry?.energy,
    skip: [...skipIds, ...tasks.filter(t => !focusCandidate(t, settings) || !fitsBudget(t, minutes)).map(t => t.id)],
    projects,
  })
  const todayTasks = tasks.filter((t) => isTodayTask(t, today) && t.status !== "done" && t.status !== "cancelled")
  const weekStart = format(startOfWeek(parseISODate(today), { weekStartsOn: settings.weekStartsOn ?? 1 }), "yyyy-MM-dd")
  const weekEnd = format(endOfWeek(parseISODate(today), { weekStartsOn: settings.weekStartsOn ?? 1 }), "yyyy-MM-dd")
  const weekTasks = tasks.filter((task) => {
    if (task.archived || task.status === "done" || task.status === "cancelled") return false
    const scheduledThisWeek = !!task.scheduledDate && task.scheduledDate >= weekStart && task.scheduledDate <= weekEnd
    const dueThisWeek = !!task.dueDate && task.dueDate >= weekStart && task.dueDate <= weekEnd
    return scheduledThisWeek || dueThisWeek
  })
  const activeProjects = projects.filter((p) => p.status === "active" && !p.archived).slice(0, 4)
  const dateLabel = format(parseISODate(today), "EEEE, d MMMM", { locale: ru })
  const hidden = new Set(settings.hiddenWidgets)
  const layouts = settings.dashboardLayouts ?? []
  const activeLayoutId = settings.activeLayoutId
  const name = settings.displayName.trim()
  const hello = name ? `${greeting()}, ${name}` : greeting()

  const createCapture = () => {
    const title = capture.trim()
    if (!title) return
    addTask({ title, status: "inbox", priority: "none" })
    setCapture("")
  }

  const blocks: Record<string, { node: ReactElement }> = {
    progress: {
      node: (
        <Card key="progress" className="flex flex-col p-5 md:p-6">
          <CardTitle title="Прогресс дня" sub={`${done} из ${total}`} />
          <div className="flex flex-1 items-center justify-center py-2">
            <Ring value={progress} caption={total === 0 ? "нет задач" : "выполнено"} />
          </div>
        </Card>
      ),
    },
    next: {
      node: (
        <Card key="next" className="p-5 md:p-6">
          <CardTitle
            title="Чем заняться?"
            sub="Подбор по сроку, приоритету и энергии"
            right={<IconSparkle className="text-[var(--color-accent)]" />}
          />
          {suggestion ? (
            <div className="space-y-4">
              <p className="text-lg font-medium leading-snug tracking-tight">{suggestion.task.title}</p>
              {suggestion.reasons.length > 0 && (
                <p className="text-xs text-white/40">{suggestion.reasons.slice(0, 3).join(" · ")}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setTaskStatus(suggestion.task.id, "in_progress")}>
                  Взять в работу
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setTaskId(suggestion.task.id)}>
                  Открыть
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSkipIds((ids) => [...ids, suggestion.task.id])}>
                  Следующая
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Нет подходящих задач</p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
            <Input
              type="number"
              min={0}
              placeholder="мин"
              max={1440}
              value={minutes ?? ""}
              onChange={(e) => {
                const n = e.target.valueAsNumber
                if (!e.target.value || (Number.isInteger(n) && n >= 0 && n <= 1440)) {
                  updateSettings({ dailyFocus: { ...focus, date: today, minutes: e.target.value ? n : undefined } })
                }
              }}
              className="w-20"
              aria-label="Доступно минут"
            />
            <span className="text-xs text-white/40">минут есть</span>
            {skipIds.length > 0 && (
              <button
                type="button"
                className="ml-auto text-xs text-white/40 underline-offset-2 hover:text-white/70 hover:underline"
                onClick={() => setSkipIds([])}
              >
                Сбросить пропущенные ({skipIds.length})
              </button>
            )}
          </div>
        </Card>
      ),
    },
    tasks: {
      node: (
        <Card key="tasks" className="min-h-[280px] p-5 md:p-6">
          <CardTitle title="Задачи на сегодня" sub={todayTasks.length ? `Осталось ${todayTasks.length}` : undefined} />
          {todayTasks.length === 0 && <p className="text-sm text-muted">Всё сделано</p>}
          <ul className="-mx-2 space-y-0.5">
            {todayTasks.slice(0, 8).map((t) => (
              <li key={t.id}>
                <div
                  role="button"
                  tabIndex={0}
                  className="group flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.045]"
                  onClick={() => setTaskId(t.id)}
                  onKeyDown={(e) => e.key === "Enter" && setTaskId(t.id)}
                >
                  <button
                    type="button"
                    aria-label={`Отметить: ${t.title}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setTaskStatus(t.id, "done")
                    }}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/25 text-transparent hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                  >
                    <IconCheck width={12} height={12} strokeWidth={2.4} />
                  </button>
                  <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ),
    },
    weekTasks: {
      node: (
        <Card key="weekTasks" className="min-h-[280px] p-5 md:p-6">
          <CardTitle
            title="Задачи на неделю"
            sub={weekTasks.length ? `${weekTasks.length} запланировано · ${format(parseISODate(weekStart), "d MMM", { locale: ru })}–${format(parseISODate(weekEnd), "d MMM", { locale: ru })}` : "На эту неделю задач нет"}
          />
          {weekTasks.length === 0 && <p className="text-sm text-muted">Добавь задачи с датой на эту неделю</p>}
          <ul className="-mx-2 space-y-0.5">
            {weekTasks.slice(0, 8).map((task) => {
              const taskDate = task.scheduledDate ?? task.dueDate
              return (
                <li key={task.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    className="group flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.045]"
                    onClick={() => setTaskId(task.id)}
                    onKeyDown={(event) => event.key === "Enter" && setTaskId(task.id)}
                  >
                    <button
                      type="button"
                      aria-label={`Отметить: ${task.title}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        setTaskStatus(task.id, "done")
                      }}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/25 text-transparent hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                    >
                      <IconCheck width={12} height={12} strokeWidth={2.4} />
                    </button>
                    <span className="min-w-0 flex-1 truncate text-sm">{task.title}</span>
                    {taskDate && <span className="shrink-0 text-[11px] tabular-nums text-white/35">{format(parseISODate(taskDate), "EEE, d MMM", { locale: ru })}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      ),
    },
    habits: {
      node: (
        <Card key="habits" className="p-5 md:p-6">
          <CardTitle title="Привычки сегодня" sub={habitsToday.length ? `${habitsDone} из ${habitsToday.length}` : undefined} />
          {habitsToday.length === 0 && <p className="text-sm text-muted">Нет запланированных</p>}
          <ul className="-mx-2 space-y-0.5">
            {habitsToday.map((h) => {
              const isDone = isDoneLog(h, logs.get(logKey(h.id, today)))
              return (
                <li key={h.id}>
                  <button
                    type="button"
                    aria-pressed={isDone}
                    onClick={() => {
                      if (isDone) clearHabitLog(h.id, today)
                      else
                        setHabitValue(
                          h.id,
                          today,
                          h.measurementType === "boolean" ? true : h.targetValue && h.targetValue > 0 ? h.targetValue : 1,
                        )
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[0.045]"
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                        isDone
                          ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[#04120b]"
                          : "border-white/25 text-transparent",
                      )}
                    >
                      <IconCheck width={12} height={12} strokeWidth={2.6} />
                    </span>
                    <span className={cn("min-w-0 flex-1 truncate text-sm", isDone && "text-white/35 line-through")}>{h.title}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
      ),
    },
    projects: {
      node: (
        <Card key="projects" className="p-5 md:p-6">
          <CardTitle title="Активные проекты" />
          {activeProjects.length === 0 && <p className="text-sm text-muted">Нет активных</p>}
          <ul className="space-y-4">
            {activeProjects.map((p) => {
              const value = projectProgress(p, tasks)
              return (
                <li key={p.id}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate">{p.title}</span>
                    <span className="text-xs tabular-nums text-white/40">{value}%</span>
                  </div>
                  <Meter value={value} />
                </li>
              )
            })}
          </ul>
        </Card>
      ),
    },
    capture: {
      node: (
        <Card key="capture" className="p-5 md:p-6">
          <CardTitle title="Быстрая задача" sub="Добавить во входящие" />
          <div className="flex gap-2">
            <Input
              ref={captureInput}
              aria-label="Что нужно сделать"
              value={capture}
              onChange={(e) => setCapture(e.target.value)}
              placeholder="Что нужно сделать…"
              className="min-w-0 flex-1"
              onKeyDown={(e) => e.key === "Enter" && createCapture()}
            />
            <Button onClick={createCapture} aria-label="Добавить задачу" className="shrink-0 !px-3.5">
              <span>Добавить</span>
            </Button>
          </div>
        </Card>
      ),
    },
  }

  const defaultWidgetOrder = WIDGETS.filter((widget) => blocks[widget.id]).map((widget) => widget.id)
  const legacyDefaultOrder = ["week", "progress", "next", "tasks", "habits", "projects", "capture"]
  const hasLegacyDefaultOrder =
    settings.widgetOrder.length === legacyDefaultOrder.length &&
    settings.widgetOrder.every((id, index) => id === legacyDefaultOrder[index])
  const order = normalizeDashboardWidgetOrder(
    hasLegacyDefaultOrder ? defaultWidgetOrder : settings.widgetOrder,
    defaultWidgetOrder,
  )
  const visible = order.filter((id) => !hidden.has(id) && blocks[id])

  return (
    <div className="space-y-8 p-4 md:p-8">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <p className="eyebrow capitalize">{dateLabel}</p>
            <time className="rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1 text-xs font-semibold tabular-nums tracking-wide text-white/75" dateTime={clockNow.toISOString()}>{clockLabel}</time>
          </div>
          <h1 className="text-[22px] font-medium tracking-tight text-white/70">{hello}</h1>
          <p className="mt-2 text-sm text-white/40">
            {done}/{total} · осталось {todayOpen} · привычки {habitsDone}/{habitsToday.length}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setEditing(!editing)}>
          {editing ? "Готово" : "Виджеты"}
        </Button>
      </section>

      {editing && (
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4" aria-label="Настройка Dashboard">
          <div>
            <p className="text-sm font-medium">Настройка виджетов</p>
            <p className="mt-1 text-xs text-white/40">
              Перетаскивайте строки или используйте стрелки, чтобы изменить порядок. Настройки сохраняются в профиле.
            </p>
          </div>
          <div className="space-y-2">
            {WIDGETS.filter((w) => blocks[w.id]).map((w) => {
              const position = order.indexOf(w.id)
              const span = settings.widgetSpans?.[w.id] ?? ""
              return (
                <div
                  key={w.id}
                  data-testid={`dashboard-widget-config-${w.id}`}
                  draggable
                  onDragStart={(event) => {
                    setDraggedWidgetId(w.id)
                    event.dataTransfer.effectAllowed = "move"
                    event.dataTransfer.setData("text/plain", w.id)
                  }}
                  onDragOver={(event) => {
                    if (draggedWidgetId && draggedWidgetId !== w.id) {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = "move"
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    const sourceId = draggedWidgetId ?? event.dataTransfer.getData("text/plain")
                    if (sourceId) {
                      updateSettings({
                        widgetOrder: moveDashboardWidget(order, sourceId, w.id),
                        activeLayoutId: undefined,
                      })
                    }
                    setDraggedWidgetId(null)
                  }}
                  onDragEnd={() => setDraggedWidgetId(null)}
                  className={cn(
                    "flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2",
                    draggedWidgetId === w.id ? "border-[var(--color-accent)] opacity-50" : "border-white/10",
                  )}
                >
                  <span className="min-w-0 flex-1 text-sm">{w.label}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Переместить ${w.label} выше`}
                      title="Переместить выше"
                      disabled={position <= 0}
                      onClick={() => {
                        const targetId = order[position - 1]
                        if (targetId) updateSettings({ widgetOrder: moveDashboardWidget(order, w.id, targetId), activeLayoutId: undefined })
                      }}
                      className="rounded-lg border border-white/10 px-2 py-1 text-xs text-white/70 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-25"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Переместить ${w.label} ниже`}
                      title="Переместить ниже"
                      disabled={position < 0 || position >= order.length - 1}
                      onClick={() => {
                        const targetId = order[position + 1]
                        if (targetId) updateSettings({ widgetOrder: moveDashboardWidget(order, targetId, w.id), activeLayoutId: undefined })
                      }}
                      className="rounded-lg border border-white/10 px-2 py-1 text-xs text-white/70 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-25"
                    >
                      ↓
                    </button>
                  </div>
                  <select
                    aria-label={`Ширина ${w.label}`}
                    value={span}
                    onChange={(event) => setWidgetSpan(w.id, event.target.value || undefined)}
                    className="rounded-lg border border-white/10 bg-[#0b100e] px-2 py-1.5 text-xs text-white/70"
                  >
                    <option value="">Автоматически</option>
                    <option value="xl:col-span-1">Обычная</option>
                    <option value="xl:col-span-2">Широкая</option>
                    <option value="md:col-span-2 xl:col-span-3">На всю ширину</option>
                  </select>
                  <button
                    type="button"
                    aria-pressed={!hidden.has(w.id)}
                    onClick={() => toggleWidget(w.id)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs",
                      hidden.has(w.id) ? "border-white/10 text-white/35" : "border-white/25 text-white/80",
                    )}
                  >
                    {hidden.has(w.id) ? "Показать" : "Скрыть"}
                  </button>
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              placeholder="Имя раскладки"
              className="w-40"
            />
            <Button size="sm" onClick={() => { saveDashboardLayout(layoutName.trim() || "Раскладка"); setLayoutName("") }}>
              Сохранить
            </Button>
            <Button size="sm" variant="ghost" onClick={() => resetDashboardLayout()}>
              Сброс
            </Button>
          </div>
          {layouts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {layouts.map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  onClick={() => applyDashboardLayout(layout.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs",
                    layout.id === activeLayoutId ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-white/15",
                  )}
                >
                  {layout.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {quickTaskWidget && blocks.capture.node}
      {!quickTaskWidget && <FocusDay key={today} today={today} suggestionId={suggestion?.task.id} />}
      {!quickTaskWidget && <DevelopmentMap today={today} />}
      <RemindersCard limit={6} />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.filter((id) => !quickTaskWidget || id !== "capture").map((id) => (
          <div
            key={id}
            data-dashboard-widget={id}
            className={cn("min-w-0", settings.widgetSpans?.[id])}
          >
            {blocks[id]?.node}
          </div>
        ))}
      </section>
    </div>
  )
}
