import { useEffect, useMemo, useState } from "react"
import type { FormEvent } from "react"
import { getCalendarTaskTime } from "@/lib/nexora/calendar"
import { isTaskOnDay } from "@/lib/nexora/calendar-display"
import { addDays, isoDate, parseISODate } from "@/lib/nexora/dates"
import { expandTasksForView } from "@/lib/nexora/task-view-occurrences"
import { useNexora } from "@/lib/nexora/store"
import { Button, Input } from "./ui"

const widgetNames = {
  calendar: "Календарь",
  "quick-task": "Быстрая задача",
  timer: "Таймер",
}

type Widget = keyof typeof widgetNames

export function readDesktopWidget(search: string): { widget: Widget; instance: string | null } | null {
  const params = new URLSearchParams(search)
  const widget = params.get("desktop-widget")
  if (widget !== "calendar" && widget !== "quick-task" && widget !== "timer") return null
  const instance = params.get("desktop-instance")
  return { widget, instance: instance && /^[a-f0-9]{12}$/.test(instance) ? instance : null }
}

const dateHeading = new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long" })
const weekday = new Intl.DateTimeFormat("ru", { weekday: "short" })

function WidgetCalendar() {
  const tasks = useNexora((state) => state.tasks)
  const [offset, setOffset] = useState(0)
  const [today, setToday] = useState(() => isoDate())
  const [selected, setSelected] = useState(today)
  useEffect(() => {
    const interval = window.setInterval(() => setToday(isoDate()), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  const start = addDays(today, offset)
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index))
  const day = days.includes(selected) ? selected : start
  const end = addDays(start, 6)
  const events = useMemo(() => expandTasksForView(tasks, { start, end }), [tasks, start, end])
  const dayTasks = events.filter((task) => isTaskOnDay(task, day))
    .sort((a, b) => (getCalendarTaskTime(a, day) ?? "").localeCompare(getCalendarTaskTime(b, day) ?? ""))

  function changeWeek(change: number) {
    setOffset(offset + change)
    setSelected(addDays(start, change))
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" aria-label="Предыдущие семь дней" onClick={() => changeWeek(-7)}>‹</Button>
        <p className="text-sm capitalize">{dateHeading.format(parseISODate(day))}</p>
        <Button size="sm" variant="ghost" aria-label="Следующие семь дней" onClick={() => changeWeek(7)}>›</Button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((date) => {
          const value = parseISODate(date)
          return (
            <button type="button" key={date} aria-pressed={day === date} aria-label={dateHeading.format(value)}
              onClick={() => setSelected(date)}
              className="rounded-lg border border-border py-1 text-sm hover:bg-white/10 aria-pressed:border-accent aria-pressed:bg-white/10">
              <span className="block text-[10px] text-muted">{weekday.format(value)}</span>
              <span>{value.getDate()}</span>
            </button>
          )
        })}
      </div>
      {dayTasks.length ? (
        <ul className="space-y-2 text-sm">
          {dayTasks.map((task) => (
            <li className="flex items-baseline gap-2" key={task.id}>
              <span className="min-w-11 shrink-0 text-xs tabular-nums text-muted">{getCalendarTaskTime(task, day) ?? "—"}</span>
              <span className="break-words [overflow-wrap:anywhere]">{task.title || "Без названия"}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">На этот день задач нет.</p>}
    </div>
  )
}

async function changeDesktopProfile(change: (state: ReturnType<typeof useNexora.getState>) => void) {
  // Read changes from the other windows before a widget command writes the shared profile.
  await useNexora.persist.rehydrate()
  change(useNexora.getState())
}

function WidgetQuickTask() {
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = title.trim()
    if (!value || busy) return
    setBusy(true)
    try {
      await changeDesktopProfile((state) => state.addTask({ title: value, status: "inbox", priority: "none" }))
      setTitle("")
      setMessage("Задача добавлена во входящие.")
    } catch {
      setMessage("Не удалось сохранить задачу.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <Input value={title} aria-label="Название задачи" placeholder="Что нужно сделать?"
        onChange={(event) => { setTitle(event.target.value); setMessage("") }} />
      <Button type="submit" disabled={!title.trim() || busy}>Добавить задачу</Button>
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </form>
  )
}

function WidgetTimer() {
  const timer = useNexora((state) => state.activeTimer)
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!timer || timer.pausedAt) return
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [timer])

  const elapsed = timer ? (timer.accumulatedMs ?? 0) +
    (timer.pausedAt ? 0 : Math.max(0, now - Date.parse(timer.startedAt))) : 0
  const milliseconds = timer?.pomodoro ? timer.pomodoro.phaseDurationMs - elapsed : elapsed
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000))
  const label = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0")).join(":")

  function toggle() {
    setError("")
    void changeDesktopProfile((state) => {
      if (!state.activeTimer) state.startTimer({ kind: "focus" })
      else if (state.activeTimer.pausedAt) state.resumeTimer()
      else state.pauseTimer()
    }).catch(() => setError("Не удалось изменить состояние таймера."))
  }

  function stop() {
    setError("")
    void changeDesktopProfile((state) => { state.stopTimer() })
      .catch(() => setError("Не удалось завершить сессию."))
  }

  return (
    <div className="space-y-3">
      <p role="timer" className="text-4xl font-semibold tabular-nums">{label}</p>
      <p className="text-sm text-muted">
        {timer?.label ?? (timer ? (timer.pausedAt ? "На паузе" : "Идёт сессия") : "Таймер остановлен")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={toggle}>{timer ? (timer.pausedAt ? "Продолжить" : "Пауза") : "Запустить"}</Button>
        {timer && <Button variant="secondary" onClick={stop}>Завершить</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-muted">{error}</p>}
    </div>
  )
}

export function DesktopWidget({ widget }: { widget: Widget }) {
  const accent = useNexora((state) => state.settings.accent)
  const route = widget === "quick-task" ? "tasks" : widget
  useEffect(() => {
    document.documentElement.style.setProperty("--color-accent", accent)
  }, [accent])
  return (
    <main className="h-full overflow-y-auto bg-[#10141b] p-4 text-slate-100">
      <header className="mb-4 flex items-baseline justify-between gap-2">
        <h1 className="text-base font-semibold">{widgetNames[widget]}</h1>
        <a className="shrink-0 text-xs text-accent hover:underline" href={import.meta.env.BASE_URL + route}
          target="_blank" rel="noopener noreferrer">Открыть Nexora</a>
      </header>
      {widget === "calendar" && <WidgetCalendar />}
      {widget === "quick-task" && <WidgetQuickTask />}
      {widget === "timer" && <WidgetTimer />}
    </main>
  )
}
