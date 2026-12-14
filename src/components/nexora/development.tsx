import { memo, useMemo, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { ChevronDown, Clock3, Crosshair, Play, X } from "lucide-react"
import {
  developmentMap,
  fitsBudget,
  focusCandidate,
  plannedMinutes,
  weekLoad,
} from "@/lib/nexora/development"
import { ActivityRadar, directionTint } from "./activity-radar"
import { getGoalProgress } from "@/lib/nexora/goals-logic"
import { dateTimeLocalDateKey, parseISODate } from "@/lib/nexora/dates"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import { Button, Card, Input, Meter } from "./ui"

function duration(minutes: number) {
  const n = Math.round(minutes)
  return n < 60 ? n + " мин" : Math.floor(n / 60) + " ч" + (n % 60 ? " " + (n % 60) + " мин" : "")
}

function shortDate(date: string) {
  return parseISODate(date).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  })
}

export const FocusDay = memo(function FocusDay({
  today,
  suggestionId,
}: {
  today: string
  suggestionId?: string
}) {
  const tasks = useNexora((s) => s.tasks)
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const timer = useNexora((s) => s.activeTimer)
  const setTaskId = useUI((s) => s.setTaskId)
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [choosing, setChoosing] = useState(false)
  const picker = useRef<HTMLDialogElement>(null)
  const focus = settings.dailyFocus?.date === today ? settings.dailyFocus : undefined
  const task = tasks.find((t) => t.id === focus?.taskId && !t.archived && !t.deletedAt)
  const active = task && focusCandidate(task, settings)
  const choices = tasks.filter((t) => focusCandidate(t, settings))
  const fits = choices.filter((t) => fitsBudget(t, focus?.minutes))
  const recommended = fits.find((t) => t.id === suggestionId)
  const week = useMemo(() => weekLoad(tasks, today, settings), [tasks, today, settings])
  const max = Math.max(1, ...week.map((d) => d.minutes))
  const estimate = task && plannedMinutes(task)
  const openPicker = () => {
    setChoosing(true)
    setQuery("")
    picker.current?.showModal()
  }
  const choose = (taskId?: string) => {
    updateSettings({
      dailyFocus: { date: today, minutes: focus?.minutes, taskId },
    })
    picker.current?.close()
  }
  const start = () => {
    if (!task || !active) return
    const store = useNexora.getState()
    if (!store.activeTimer)
      store.startTimer({
        kind: "focus",
        title: task.title,
        taskId: task.id,
        projectId: task.projectId ?? task.projectIds?.[0],
      })
    void navigate({ to: "/timer" })
  }
  const matches = !choosing
    ? []
    : choices
        .filter((t) => t.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
        .sort((a, b) => Number(fitsBudget(b, focus?.minutes)) - Number(fitsBudget(a, focus?.minutes)))
  return (
    <section aria-label="Фокус дня" className="space-y-3">
      <Card
        className="grid min-w-0 gap-5 p-5 md:p-6 xl:grid-cols-[1.25fr_1fr]"
        style={{
          backgroundImage: "radial-gradient(ellipse at 0% 0%, var(--color-accent-soft), transparent 68%)",
        }}
      >
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-medium text-accent">
              <Crosshair size={17} />
              Фокус дня
            </h2>
            <label className="flex items-center gap-2 text-xs text-muted">
              Сегодня доступно
              <Input
                className="w-20 py-1 text-center tabular-nums"
                aria-label="Бюджет дня в минутах"
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                placeholder="∞"
                value={focus?.minutes ?? ""}
                onChange={(e) => {
                  const n = e.target.valueAsNumber
                  if (!e.target.value || (Number.isInteger(n) && n >= 0 && n <= 1440))
                    updateSettings({
                      dailyFocus: {
                        ...focus,
                        date: today,
                        minutes: e.target.value ? n : undefined,
                      },
                    })
                }}
              />
              мин
            </label>
          </div>
          {task ? (
            <button
              type="button"
              className="block text-left text-xl font-medium leading-tight tracking-tight [overflow-wrap:anywhere] hover:text-accent md:text-2xl"
              onClick={() => setTaskId(task.id)}
            >
              {task.title}
            </button>
          ) : (
            <p className="text-xl font-medium tracking-tight md:text-2xl">
              {choices.length ? "Что сегодня главное?" : "Начните с первой задачи"}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {task && (
              <span className="mr-1 inline-flex items-center gap-1 text-xs text-muted">
                <Clock3 size={14} />
                {estimate ? "Оценка · " + duration(estimate) : "Без оценки"}
              </span>
            )}
            {active && (
              <Button size="sm" onClick={start}>
                {timer ? (
                  timer.taskId === task.id ? (
                    "К таймеру"
                  ) : (
                    "Открыть активный таймер"
                  )
                ) : (
                  <span className="flex items-center gap-1">
                    <Play size={13} fill="currentColor" />
                    Начать
                  </span>
                )}
              </Button>
            )}
            {task && !active && <span className="text-accent">Задача закрыта</span>}
            {choices.length || task ? (
              <Button size="sm" variant={task ? "secondary" : "primary"} onClick={openPicker}>
                {task ? "Сменить" : "Выбрать задачу"}
              </Button>
            ) : (
              <Button size="sm" onClick={() => void navigate({ to: "/tasks" })}>
                К задачам
              </Button>
            )}
          </div>
          {active && !fitsBudget(task, focus?.minutes) && (
            <p className="text-xs text-muted">
              {estimate ? "Оценка превышает бюджет дня." : "Укажите оценку, чтобы сравнить с бюджетом."}
            </p>
          )}
          {!task && recommended && (
            <button
              type="button"
              onClick={() => choose(recommended.id)}
              className="block max-w-full truncate text-left text-xs text-muted hover:text-accent"
            >
              В фокус → {recommended.title}
              {plannedMinutes(recommended) ? " · " + duration(plannedMinutes(recommended)!) : ""}
            </button>
          )}
          {focus?.minutes !== undefined && !fits.length && choices.length > 0 && (
            <p className="text-xs text-muted">Нет задач с оценкой в пределах бюджета</p>
          )}
        </div>
        <div className="min-w-0 border-t border-white/10 pt-4 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-medium">План на 7 дней</h3>
          </div>
          <ol className="mt-4 grid grid-cols-7 gap-1.5">
            {week.map((d, i) => {
              const label =
                shortDate(d.date) +
                " · задач " +
                d.count +
                " · " +
                duration(d.minutes) +
                " · без оценки " +
                d.unknown
              return (
                <li
                  key={d.date}
                  title={label}
                  aria-label={label}
                  className={"min-w-0 text-center text-xs tabular-nums " + (i ? "text-muted" : "text-accent")}
                >
                  <div className="flex h-10 items-end rounded-md bg-white/5">
                    <div
                      className="w-full rounded-md bg-accent/70 motion-safe:transition-[height]"
                      style={{
                        height: d.minutes ? Math.max(6, (100 * d.minutes) / max) + "%" : "0%",
                      }}
                    />
                  </div>
                  <div className="mt-1.5">
                    {parseISODate(d.date).toLocaleDateString("ru", {
                      weekday: "short",
                    })}
                  </div>
                  <div className="mt-1 text-[11px]">
                    {d.minutes || (!d.unknown ? "—" : "")}
                    {d.unknown ? "+" : ""}
                  </div>
                </li>
              )
            })}
          </ol>
          <p className="mt-2 text-[11px] text-muted">
            Осталось по плану, мин
            {week.some((d) => d.unknown) ? " · + есть задачи без оценки" : ""}
          </p>
        </div>
      </Card>
      <dialog
        ref={picker}
        onClose={() => setChoosing(false)}
        aria-label="Выбор фокуса"
        className="fixed inset-0 m-auto max-h-[80dvh] w-[min(92vw,480px)] rounded-3xl border border-white/10 bg-[var(--color-surface-solid)] p-5 text-[var(--color-text)] backdrop:bg-black/65"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-medium">Выбор фокуса</h3>
          <button type="button" aria-label="Закрыть выбор" onClick={() => picker.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <Input
          aria-label="Найти задачу"
          placeholder="Поиск по названию"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="my-3 text-xs text-muted">
          Даты останутся прежними.
          {focus?.minutes !== undefined ? " В бюджете · " + fits.length : ""}
        </p>
        <div className="max-h-[42dvh] overflow-y-auto">
          {matches.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => choose(t.id)}
              className="flex w-full items-center justify-between gap-3 rounded-xl p-3 text-left text-sm hover:bg-white/5"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{t.title}</span>
              <span
                className={
                  "shrink-0 text-xs " + (fitsBudget(t, focus?.minutes) ? "text-accent" : "text-muted")
                }
              >
                {plannedMinutes(t) ? duration(plannedMinutes(t)!) : "Без оценки"}
              </span>
            </button>
          ))}
          {!matches.length && <p className="text-sm text-muted">Нет подходящих задач</p>}
        </div>
        {task && (
          <Button size="sm" variant="ghost" onClick={() => choose()}>
            Убрать из фокуса
          </Button>
        )}
      </dialog>
    </section>
  )
})

export const DevelopmentMap = memo(function DevelopmentMap({ today }: { today: string }) {
  const [period, setPeriod] = useState<7 | 30 | 90>(7)
  const [selected, select] = useState("")
  const directions = useNexora((s) => s.directions)
  const projects = useNexora((s) => s.projects)
  const tasks = useNexora((s) => s.tasks)
  const goals = useNexora((s) => s.goals)
  const sessions = useNexora((s) => s.sessions)
  const settings = useNexora((s) => s.settings)
  const rows = useMemo(
    () => developmentMap({ directions, projects, tasks, goals, sessions, settings }, today, period),
    [directions, projects, tasks, goals, sessions, settings, today, period],
  )
  const max = Math.max(1, ...rows.map((row) => Math.max(row.minutes, row.previousMinutes)))
  return (
    <Card role="region" aria-label="Баланс активности" className="min-w-0 space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Баланс активности</h2>
        <div className="flex gap-1">
          {([7, 30, 90] as const).map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={period === days}
              onClick={() => setPeriod(days)}
              className="rounded-full px-3 py-2 text-xs text-muted aria-pressed:bg-[var(--color-accent-soft)] aria-pressed:text-accent"
            >
              {days} дней
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted">
        Минуты по записям таймера без перерывов · Нажмите на направление для подробностей
      </p>
      {rows.length > 0 && <ActivityRadar rows={rows} max={max} today={today} period={period} />}
      {!rows.length ? (
        <p>Создайте направление в разделе «Проекты»</p>
      ) : (
        !rows.some((r) => r.minutes || r.tasks.length) && (
          <p>За этот период нет записей времени и закрытых задач по направлениям.</p>
        )
      )}
      {rows.map((row, index) => {
        const id = row.direction.id
        const expanded = selected === id
        return (
          <div key={id}>
            <button
              type="button"
              className="w-full space-y-2 text-left"
              aria-expanded={expanded}
              onClick={() => select(expanded ? "" : id)}
            >
              <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
                <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: directionTint(row.direction.color) }}
                  />
                  {rows.length > 8 ? index + 1 + ". " : ""}
                  {row.direction.title}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  Закрыто · {row.tasks.length}
                  <strong className="text-accent">{duration(row.minutes)}</strong>
                  <span>Ранее · {duration(row.previousMinutes)}</span>
                  <ChevronDown size={14} />
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-accent motion-safe:transition-[width]"
                  style={{ width: (row.minutes * 100) / max + "%" }}
                />
              </div>
            </button>
            {expanded && (
              <div className="mt-3 space-y-3 rounded-xl bg-white/[.04] p-4 text-sm [overflow-wrap:anywhere]">
                <h3>Закрытые задачи · {row.tasks.length}</h3>
                {row.tasks.map((t) => (
                  <p key={t.id} className="text-muted">
                    {shortDate(dateTimeLocalDateKey(t.completedAt)!)} · {t.title}
                    {plannedMinutes(t) ? " · оценка " + duration(plannedMinutes(t)!) : ""}
                  </p>
                ))}
                <h3>Фактическое время · {duration(row.minutes)}</h3>
                {row.sessions.map((s) => (
                  <p key={s.id} className="text-muted">
                    {shortDate(dateTimeLocalDateKey(s.startedAt)!)} ·{" "}
                    {s.title || tasks.find((t) => t.id === s.taskId)?.title || "Сессия"} ·{" "}
                    {duration(s.durationMinutes)}
                  </p>
                ))}
                {!!row.goals.length && <h3>Текущий прогресс целей</h3>}
                {row.goals.map((goal) => (
                  <div key={goal.id}>
                    {goal.title} · {getGoalProgress(goal)}%
                    <Meter value={getGoalProgress(goal)} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </Card>
  )
})
