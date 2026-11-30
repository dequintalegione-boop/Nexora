import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { isScheduled, isDoneLog, logKey, logMap } from "@/lib/nexora/logic"
import { buildHabitHeatmap, computeHabitHistoryStats, heatLevel } from "@/lib/nexora/habit-history"
import type { Measurement } from "@/lib/nexora/types"
import { Button, Card, Input, Select } from "./ui"

const WEEKDAYS = [
  { label: "Пн", value: 1 },
  { label: "Вт", value: 2 },
  { label: "Ср", value: 3 },
  { label: "Чт", value: 4 },
  { label: "Пт", value: 5 },
  { label: "Сб", value: 6 },
  { label: "Вс", value: 0 },
] as const

const HEAT_BG = [
  "bg-white/[0.06]",
  "bg-emerald-500/25",
  "bg-emerald-500/40",
  "bg-emerald-500/60",
  "bg-emerald-400/85",
] as const

export function HabitsPage() {
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const addHabit = useNexora((s) => s.addHabit)
  const updateHabit = useNexora((s) => s.updateHabit)
  const setHabitValue = useNexora((s) => s.setHabitValue)
  const skipHabit = useNexora((s) => s.skipHabit)
  const clearHabitLog = useNexora((s) => s.clearHabitLog)

  const today = isoDate()
  const logs = useMemo(() => logMap(habitLogs), [habitLogs])
  const [title, setTitle] = useState("")
  const [measurement, setMeasurement] = useState<Measurement>("boolean")
  const [unit, setUnit] = useState("")
  const [targetValue, setTargetValue] = useState("")
  const [icon, setIcon] = useState("")
  const [scheduleDays, setScheduleDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0])
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [reminderTime, setReminderTime] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formError, setFormError] = useState("")
  const [windowDays, setWindowDays] = useState<30 | 90 | 365>(30)

  const activeHabits = habits.filter((h) => h.active && !h.archived)
  const pausedHabits = habits.filter((h) => !h.active && !h.archived)

  const resetForm = () => {
    setTitle("")
    setMeasurement("boolean")
    setUnit("")
    setTargetValue("")
    setIcon("")
    setScheduleDays([1, 2, 3, 4, 5, 6, 0])
    setStartDate("")
    setEndDate("")
    setReminderTime("")
    setEditingId(null)
    setFormError("")
  }

  const handleSave = () => {
    if (!title.trim()) {
      setFormError("Укажите название привычки.")
      return
    }
    if (scheduleDays.length === 0) {
      setFormError("Выберите хотя бы один день выполнения.")
      return
    }
    if (startDate && endDate && startDate > endDate) {
      setFormError("Дата окончания не может быть раньше даты начала.")
      return
    }

    let target: number | undefined
    if (measurement !== "boolean" && targetValue.trim()) {
      target = Number(targetValue)
      if (!Number.isFinite(target) || target <= 0) {
        setFormError("Целевое значение должно быть положительным числом.")
        return
      }
    }

    const patch = {
      title: title.trim(),
      measurementType: measurement,
      unit: measurement === "boolean" ? undefined : unit.trim() || undefined,
      targetValue: measurement === "boolean" ? undefined : target,
      icon: icon.trim() || undefined,
      schedule: { days: [...scheduleDays].sort((a, b) => a - b) },
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      reminderTime: reminderTime || undefined,
    }

    if (editingId) {
      updateHabit(editingId, patch)
    } else {
      addHabit({ ...patch, active: true })
    }
    resetForm()
  }

  const beginEdit = (habit: (typeof habits)[number]) => {
    setEditingId(habit.id)
    setTitle(habit.title)
    setMeasurement(habit.measurementType)
    setUnit(habit.unit ?? "")
    setTargetValue(habit.targetValue != null ? String(habit.targetValue) : "")
    setIcon(habit.icon ?? "")
    setScheduleDays([...habit.schedule.days])
    setStartDate(habit.startDate ?? "")
    setEndDate(habit.endDate ?? "")
    setReminderTime(habit.reminderTime ?? "")
    setFormError("")
  }

  const toggleDay = (day: number) => {
    setScheduleDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    )
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Привычки</h1>
        <p className="mt-1 text-sm text-muted">
          Настраиваемый график, цели, серии и тепловая карта выполнения
        </p>
      </div>

      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-medium">
              {editingId ? "Редактирование привычки" : "Новая привычка"}
            </h2>
            <p className="mt-1 text-xs text-muted">
              Настройте измерение, цель, дни и период активности
            </p>
          </div>
          {editingId && (
            <Button size="sm" variant="ghost" onClick={resetForm}>
              Отмена
            </Button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="mb-1 block text-xs text-muted">Название</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например, читать каждый день"
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Тип измерения</label>
            <Select
              value={measurement}
              onChange={(e) => setMeasurement(e.target.value as Measurement)}
            >
              <option value="boolean">Да / Нет</option>
              <option value="number">Числовое значение</option>
              <option value="duration">Продолжительность</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Иконка или emoji</label>
            <Input value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="📚" />
          </div>
          {measurement !== "boolean" && (
            <>
              <div>
                <label className="mb-1 block text-xs text-muted">Единица измерения</label>
                <Input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder={measurement === "duration" ? "мин" : "страниц, км..."}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Целевое значение</label>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  placeholder="Например, 30"
                />
              </div>
            </>
          )}
          <div>
            <label className="mb-1 block text-xs text-muted">Начало активности</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Окончание активности</label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted">Время напоминания</label>
            <Input
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              aria-label="Время напоминания"
            />
            <p className="mt-1 text-[11px] text-muted">Системное уведомление в выбранное время, пока Nexora открыта.</p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs text-muted">Дни выполнения</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => {
              const selected = scheduleDays.includes(day.value)
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleDay(day.value)}
                  className={
                    "rounded-lg border px-3 py-1.5 text-xs transition " +
                    (selected
                      ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-accent)]"
                      : "border-white/15 text-white/50 hover:bg-white/[0.04]")
                  }
                >
                  {day.label}
                </button>
              )
            })}
          </div>
        </div>

        {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={handleSave}>
            {editingId ? "Сохранить изменения" : "Добавить привычку"}
          </Button>
          {editingId && (
            <Button variant="ghost" onClick={resetForm}>
              Отменить редактирование
            </Button>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-medium">История выполнения</h2>
        <div className="flex gap-2">
          {([30, 90, 365] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={windowDays === d}
              onClick={() => setWindowDays(d)}
              className={
                "rounded-full border px-3 py-1 text-xs " +
                (windowDays === d
                  ? "border-[var(--color-accent)] text-[var(--color-accent)]"
                  : "border-white/15 text-white/50")
              }
            >
              {d === 365 ? "Год" : d === 90 ? "Квартал" : "Месяц"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {activeHabits.map((habit) => {
          const key = logKey(habit.id, today)
          const log = logs.get(key)
          const done = isDoneLog(habit, log)
          const scheduled = isScheduled(habit, today)
          const stats = computeHabitHistoryStats(habit, habitLogs, today, windowDays)
          const heatDays = windowDays === 30 ? 28 : windowDays === 90 ? 84 : 365
          const heat = buildHabitHeatmap(habit, habitLogs, today, heatDays)

          return (
            <Card key={habit.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium">
                    <span className="mr-1.5">{habit.icon || "◦"}</span>
                    {habit.title}
                  </div>
                  <div className="text-xs text-muted">
                    {habit.measurementType === "boolean"
                      ? "Отметка"
                      : `${habit.unit || "значение"}${habit.targetValue != null ? ` · цель ${habit.targetValue}` : ""}`}
                    {habit.reminderTime ? ` · напомнить в ${habit.reminderTime}` : ""}
                  </div>
                </div>
                {scheduled && (
                  <span
                    className={
                      "rounded px-2 py-0.5 text-xs " +
                      (done ? "bg-emerald-500/20 text-emerald-400" : "bg-white/10")
                    }
                  >
                    {done ? "Сделано" : "Сегодня"}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-white/50">
                <div>
                  <div className="text-sm font-medium tabular-nums text-white/80">{stats.regularity}%</div>
                  <div>регулярность</div>
                </div>
                <div>
                  <div className="text-sm font-medium tabular-nums text-white/80">{stats.currentStreak}</div>
                  <div>серия</div>
                </div>
                <div>
                  <div className="text-sm font-medium tabular-nums text-white/80">{stats.longestStreak}</div>
                  <div>рекорд</div>
                </div>
              </div>
              <div className="text-[11px] text-white/40">
                {stats.done} из {stats.due} · пропусков {stats.skipped} · частично {stats.partial} · промахов {stats.missed}
              </div>

              <div
                className="grid gap-[3px]"
                style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
                title="Тепловая карта выполнения за выбранный период"
              >
                {heat.map((cell) => {
                  const level = heatLevel(cell.intensity, cell.status)
                  return (
                    <div
                      key={cell.date}
                      title={`${cell.date}: ${cell.status}`}
                      className={`aspect-square rounded-[3px] ${HEAT_BG[level] ?? HEAT_BG[0]}`}
                    />
                  )
                })}
              </div>

              {scheduled && (
                <div className="flex flex-wrap gap-2">
                  {habit.measurementType === "boolean" ? (
                    <>
                      <Button
                        size="sm"
                        variant={done ? "primary" : "secondary"}
                        onClick={() => setHabitValue(habit.id, today, true)}
                      >
                        ✓
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => skipHabit(habit.id, today)}>
                        Пропуск
                      </Button>
                      {log && (
                        <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Снять отметку о привычке «${habit.title}» за сегодня?`)) clearHabitLog(habit.id, today) }}>
                          Сброс
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <Input
                        key={`${habit.id}-${log?.updatedAt ?? "empty"}`}
                        type="number"
                        min={0}
                        step="any"
                        placeholder={habit.targetValue != null ? `Цель: ${habit.targetValue}` : "Значение"}
                        className="w-28"
                        defaultValue={typeof log?.value === "number" && !log.skipped ? String(log.value) : ""}
                        onBlur={(e) => {
                          const raw = e.target.value.trim()
                          if (!raw) {
                            if (log && window.confirm(`Удалить отметку о привычке «${habit.title}» за сегодня?`)) {
                              clearHabitLog(habit.id, today)
                            }
                            return
                          }
                          const value = Number(raw)
                          if (Number.isFinite(value) && value >= 0) setHabitValue(habit.id, today, value)
                        }}
                      />
                      <Button size="sm" variant="ghost" onClick={() => skipHabit(habit.id, today)}>
                        Пропуск
                      </Button>
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t border-white/10 pt-2">
                <Button size="sm" variant="ghost" onClick={() => beginEdit(habit)}>
                  Изменить
                </Button>
                <Button size="sm" variant="ghost" onClick={() => updateHabit(habit.id, { active: false })}>
                  Пауза
                </Button>
              </div>
            </Card>
          )
        })}
      </div>

      {activeHabits.length === 0 && (
        <Card className="p-8 text-center text-muted">Нет активных привычек — добавьте первую</Card>
      )}

      {pausedHabits.length > 0 && (
        <Card className="space-y-3 p-4">
          <div>
            <h2 className="text-[15px] font-medium">На паузе</h2>
            <p className="mt-1 text-xs text-muted">История привычек сохраняется, пока они приостановлены</p>
          </div>
          <ul className="space-y-2">
            {pausedHabits.map((habit) => (
              <li key={habit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2">
                <span className="text-sm">{habit.icon || "◦"} {habit.title}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => beginEdit(habit)}>
                    Изменить
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => updateHabit(habit.id, { active: true })}>
                    Возобновить
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
