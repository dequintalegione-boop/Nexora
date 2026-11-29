import { useEffect, useMemo, useState } from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { addDays, isoDate } from "@/lib/nexora/dates"
import {
  doneTasksForDate,
  habitLogFor,
  habitsForDate,
  isHabitDone,
  openTasksForDate,
  overdueOpenTasks,
} from "@/lib/nexora/journal-day"
import { buildMetricsPatch, getWellbeingMetrics, readMetricValue } from "@/lib/nexora/wellbeing"
import { Button, Card, Input, Textarea } from "./ui"

export function JournalPage() {
  const navigate = useNavigate()
  const search = useSearch({ from: "/journal" })
  const entries = useNexora((s) => s.entries)
  const upsertEntry = useNexora((s) => s.upsertEntry)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const tasks = useNexora((s) => s.tasks)
  const setHabitValue = useNexora((s) => s.setHabitValue)
  const clearHabitLog = useNexora((s) => s.clearHabitLog)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const settings = useNexora((s) => s.settings)
  const wellbeingMetrics = useMemo(() => getWellbeingMetrics(settings), [settings])

  const [date, setDate] = useState(search.date ?? isoDate())

  useEffect(() => {
    if (search.date) setDate(search.date)
  }, [search.date])

  const entry = entries.find((e) => e.date === date)

  const [metricValues, setMetricValues] = useState<Record<string, string>>({})
  const [focus, setFocus] = useState("")
  const [gratitude, setGratitude] = useState("")
  const [wins, setWins] = useState("")
  const [wentWell, setWentWell] = useState("")
  const [improve, setImprove] = useState("")
  const [thoughts, setThoughts] = useState("")
  const [notes, setNotes] = useState("")
  const [tomorrowFocus, setTomorrowFocus] = useState("")
  const [tomorrowNotes, setTomorrowNotes] = useState("")

  useEffect(() => {
    const e = entries.find((x) => x.date === date)
    const next: Record<string, string> = {}
    for (const m of getWellbeingMetrics(settings)) {
      const v = readMetricValue(e, m)
      if (v != null) next[m.id] = String(v)
    }
    setMetricValues(next)
    setFocus(e?.focus ?? "")
    setGratitude(e?.reflection?.gratitude ?? "")
    setWins(e?.reflection?.wins ?? e?.wins ?? "")
    setWentWell(e?.reflection?.wentWell ?? "")
    setImprove(e?.reflection?.improve ?? "")
    setThoughts(e?.freeThoughts ?? "")
    setNotes(e?.notes ?? "")
    setTomorrowFocus(e?.tomorrowFocus ?? "")
    setTomorrowNotes(e?.tomorrowNotes ?? "")
  }, [date, entries, settings])

  const dayHabits = useMemo(() => habitsForDate(habits, date), [habits, date])
  const openTasks = useMemo(() => openTasksForDate(tasks, date), [tasks, date])
  const doneTasks = useMemo(() => doneTasksForDate(tasks, date), [tasks, date])
  const overdue = useMemo(() => overdueOpenTasks(tasks, date), [tasks, date])

  const habitsDoneCount = dayHabits.filter((h) => isHabitDone(habitLogFor(habitLogs, h.id, date), h)).length

  const save = () => {
    upsertEntry(date, {
      ...buildMetricsPatch(wellbeingMetrics, metricValues),
      focus: focus || undefined,
      notes: notes || undefined,
      wins: wins || undefined,
      reflection: {
        gratitude: gratitude || undefined,
        wins: wins || undefined,
        wentWell: wentWell || undefined,
        improve: improve || undefined,
      },
      freeThoughts: thoughts || undefined,
      tomorrowFocus: tomorrowFocus || undefined,
      tomorrowNotes: tomorrowNotes || undefined,
    })
  }

  const toggleHabit = (habitId: string) => {
    const habit = habits.find((item) => item.id === habitId)
    if (!habit) return
    const log = habitLogFor(habitLogs, habitId, date)
    if (isHabitDone(log, habit)) clearHabitLog(habitId, date)
    else setHabitValue(habitId, date, true)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Ежедневник</h1>
          <p className="mt-1 text-sm text-muted">Самочувствие, привычки, задачи, рефлексия</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>
            ←
          </Button>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, 1))}>
            →
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDate(isoDate())}>
            Сегодня
          </Button>
        </div>
      </div>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Самочувствие</h2>
        <div className="grid grid-cols-2 gap-4">
          {wellbeingMetrics.map((m) => (
            <div key={m.id}>
              <label className="text-sm text-muted">
                {m.label} ({m.min}–{m.max})
              </label>
              <Input
                type="number"
                min={m.min}
                max={m.max}
                value={metricValues[m.id] ?? ""}
                onChange={(e) => setMetricValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div>
          <label className="text-sm text-muted">Фокус дня</label>
          <Input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Главное на этот день…" />
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium">Привычки</h2>
          <span className="text-xs text-muted">
            {habitsDoneCount}/{dayHabits.length}
          </span>
        </div>
        {dayHabits.length === 0 ? (
          <p className="text-sm text-muted">На этот день нет активных привычек</p>
        ) : (
          <ul className="space-y-2">
            {dayHabits.map((h) => {
              const log = habitLogFor(habitLogs, h.id, date)
              const done = isHabitDone(log, h)
              return (
                <li key={h.id}>
                  {h.measurementType === "boolean" ? (
                    <button
                      type="button"
                      aria-pressed={done}
                      onClick={() => toggleHabit(h.id)}
                      className="flex w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-left text-sm hover:bg-white/[0.04]"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs ${
                          done ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300" : "border-white/20 text-white/30"
                        }`}
                      >
                        {done ? "✓" : ""}
                      </span>
                      <span className={done ? "text-white/50 line-through" : ""}>{h.title}</span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm">{h.title}</p>
                        <p className="text-xs text-muted">
                          Цель: {h.targetValue ?? 1}{h.unit ? ` ${h.unit}` : ""}
                          {typeof log?.value === "number" && !log.skipped ? ` · ${log.value} внесено` : ""}
                          {done ? " · выполнено" : ""}
                        </p>
                      </div>
                      <Input
                        key={`${h.id}-${date}-${log?.updatedAt ?? "empty"}`}
                        type="number"
                        min={0}
                        step="any"
                        className="w-24 shrink-0"
                        defaultValue={typeof log?.value === "number" && !log.skipped ? String(log.value) : ""}
                        onBlur={(event) => {
                          const raw = event.target.value.trim()
                          if (!raw) {
                            if (log) clearHabitLog(h.id, date)
                            return
                          }
                          const value = Number(raw)
                          if (Number.isFinite(value) && value >= 0) setHabitValue(h.id, date, value)
                        }}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium">Задачи на день</h2>
          <Button size="sm" variant="ghost" onClick={() => void navigate({ to: "/tasks" })}>
            Все задачи
          </Button>
        </div>
        {overdue.length > 0 && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-2">
            <p className="mb-1 text-xs font-medium text-amber-200/80">Просроченные</p>
            <ul className="space-y-1">
              {overdue.slice(0, 5).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-amber-100/90">{t.title}</span>
                  <Button size="sm" variant="ghost" onClick={() => setTaskStatus(t.id, "done")}>
                    ✓
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {openTasks.length === 0 && doneTasks.length === 0 ? (
          <p className="text-sm text-muted">Нет задач с датой на этот день</p>
        ) : (
          <ul className="space-y-2">
            {openTasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm">
                <span className="truncate">{t.title}</span>
                <Button size="sm" variant="ghost" onClick={() => setTaskStatus(t.id, "done")}>
                  Готово
                </Button>
              </li>
            ))}
            {doneTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-1 text-sm text-white/40 line-through">
                {t.title}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Рефлексия</h2>
        <div>
          <label className="text-sm text-muted">Благодарность</label>
          <Textarea value={gratitude} onChange={(e) => setGratitude(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Победы</label>
          <Textarea value={wins} onChange={(e) => setWins(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Что прошло хорошо</label>
          <Textarea value={wentWell} onChange={(e) => setWentWell(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Что улучшить</label>
          <Textarea value={improve} onChange={(e) => setImprove(e.target.value)} rows={2} />
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Заметки</h2>
        <div>
          <label className="text-sm text-muted">Свободные мысли</label>
          <Textarea value={thoughts} onChange={(e) => setThoughts(e.target.value)} rows={3} />
        </div>
        <div>
          <label className="text-sm text-muted">Прочие заметки</label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Завтра</h2>
        <div>
          <label className="text-sm text-muted">Главный результат</label>
          <Input
            value={tomorrowFocus}
            onChange={(e) => setTomorrowFocus(e.target.value)}
            placeholder="Что должно быть сделано завтра…"
          />
        </div>
        <div>
          <label className="text-sm text-muted">Подготовка</label>
          <Textarea
            value={tomorrowNotes}
            onChange={(e) => setTomorrowNotes(e.target.value)}
            rows={2}
            placeholder="Что подготовить с вечера…"
          />
        </div>
      </Card>

      <div className="flex gap-2">
        <Button onClick={save}>Сохранить</Button>
        {!entry && <span className="self-center text-xs text-muted">Записи за этот день ещё нет</span>}
      </div>
    </div>
  )
}
