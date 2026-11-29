import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { isScheduled, isDoneLog, logKey, logMap } from "@/lib/nexora/logic"
import { buildHabitHeatmap, computeHabitHistoryStats, heatLevel } from "@/lib/nexora/habit-history"
import type { Measurement } from "@/lib/nexora/types"
import { Button, Card, Input, Select } from "./ui"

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
  const setHabitValue = useNexora((s) => s.setHabitValue)
  const skipHabit = useNexora((s) => s.skipHabit)
  const clearHabitLog = useNexora((s) => s.clearHabitLog)

  const today = isoDate()
  const logs = useMemo(() => logMap(habitLogs), [habitLogs])
  const [title, setTitle] = useState("")
  const [measurement, setMeasurement] = useState<Measurement>("boolean")
  const [windowDays, setWindowDays] = useState<30 | 90 | 365>(30)

  const activeHabits = habits.filter((h) => h.active && !h.archived)

  const handleAdd = () => {
    if (!title.trim()) return
    addHabit({
      title: title.trim(),
      measurementType: measurement,
      schedule: { days: [1, 2, 3, 4, 5, 6, 0] },
      active: true,
    })
    setTitle("")
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Привычки</h1>
          <p className="mt-1 text-sm text-muted">Серии, регулярность и тепловая карта за период</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Новая привычка..."
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Select value={measurement} onChange={(e) => setMeasurement(e.target.value as Measurement)}>
            <option value="boolean">Да/Нет</option>
            <option value="number">Число</option>
            <option value="duration">Время</option>
          </Select>
          <Button onClick={handleAdd}>Добавить</Button>
        </div>
      </div>

      <div className="flex gap-2">
        {([30, 90, 365] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setWindowDays(d)}
            className={`rounded-full border px-3 py-1 text-xs ${
              windowDays === d ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-white/15 text-white/50"
            }`}
          >
            {d === 365 ? "Год" : d === 90 ? "Квартал" : "Месяц"}
          </button>
        ))}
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
                <div>
                  <div className="font-medium">{habit.title}</div>
                  <div className="text-xs text-muted">
                    {habit.measurementType === "boolean" ? "Отметка" : habit.unit || "значение"}
                  </div>
                </div>
                {scheduled && (
                  <span
                    className={`rounded px-2 py-0.5 text-xs ${done ? "bg-emerald-500/20 text-emerald-400" : "bg-white/10"}`}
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
                {stats.done} из {stats.due} · пропусков {stats.skipped} · промахов {stats.missed}
              </div>

              <div
                className="grid gap-[3px]"
                style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
                title="Тепловая карта (нед. столбцы)"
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
                <div className="flex gap-2">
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
                        <Button size="sm" variant="ghost" onClick={() => clearHabitLog(habit.id, today)}>
                          Сброс
                        </Button>
                      )}
                    </>
                  ) : (
                    <Input
                      type="number"
                      placeholder="Значение"
                      className="w-24"
                      defaultValue={typeof log?.value === "number" ? log.value : ""}
                      onBlur={(e) => {
                        const v = Number(e.target.value)
                        if (!Number.isNaN(v)) setHabitValue(habit.id, today, v)
                      }}
                    />
                  )}
                </div>
              )}
            </Card>
          )
        })}
      </div>

      {activeHabits.length === 0 && (
        <Card className="p-8 text-center text-muted">Нет активных привычек — добавьте первую</Card>
      )}
    </div>
  )
}
