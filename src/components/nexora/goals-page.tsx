import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import {
  HORIZON_LABEL,
  OUTCOME_LABEL,
  clampProgress,
  defaultOutcomeForClose,
  groupGoalsByHorizon,
  isGoalOverdue,
} from "@/lib/nexora/goals-logic"
import type { Horizon } from "@/lib/nexora/types"
import { Button, Card, Input, Select, Meter } from "./ui"

export function GoalsPage() {
  const goals = useNexora((s) => s.goals)
  const addGoal = useNexora((s) => s.addGoal)
  const updateGoal = useNexora((s) => s.updateGoal)

  const [title, setTitle] = useState("")
  const [horizon, setHorizon] = useState<Horizon>("monthly")
  const [targetDate, setTargetDate] = useState("")
  const today = isoDate()

  const active = goals.filter((g) => !g.archived && g.status === "active")
  const closed = goals.filter((g) => !g.archived && g.status !== "active")
  const groups = useMemo(() => groupGoalsByHorizon(active), [active])
  const overdueCount = active.filter((g) => isGoalOverdue(g, today)).length

  const handleAdd = () => {
    if (!title.trim()) return
    addGoal({
      title: title.trim(),
      horizon,
      status: "active",
      targetDate: targetDate || undefined,
    })
    setTitle("")
    setTargetDate("")
  }

  const closeGoal = (id: string, status: "completed" | "abandoned", goal: (typeof goals)[0]) => {
    const outcome = defaultOutcomeForClose(goal, status, today)
    updateGoal(id, { status, outcome })
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Цели</h1>
          <p className="mt-1 text-sm text-muted">
            По горизонтам · прогресс и фактический итог
            {overdueCount > 0 ? ` · просрочено ${overdueCount}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Новая цель..."
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Select value={horizon} onChange={(e) => setHorizon(e.target.value as Horizon)}>
            {Object.entries(HORIZON_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="w-36" />
          <Button onClick={handleAdd}>Добавить</Button>
        </div>
      </div>

      {groups.map(({ horizon: h, goals: list }) => (
        <section key={h} className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">{HORIZON_LABEL[h]}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((goal) => {
              const overdue = isGoalOverdue(goal, today)
              return (
                <Card key={goal.id} className={`space-y-3 p-4 ${overdue ? "border-amber-500/25" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium">{goal.title}</div>
                    <span className="text-xs text-muted">{HORIZON_LABEL[goal.horizon]}</span>
                  </div>
                  {goal.description && <p className="text-sm text-muted">{goal.description}</p>}
                  {goal.targetDate && (
                    <p className={`text-xs ${overdue ? "text-amber-300" : "text-muted"}`}>
                      Срок {goal.targetDate.slice(0, 10)}
                      {overdue ? " · просрочена" : ""}
                    </p>
                  )}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-white/45">
                      <span>Прогресс</span>
                      <span className="tabular-nums">{goal.progress}%</span>
                    </div>
                    <Meter value={goal.progress} />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={goal.progress}
                      className="mt-2 w-full accent-[var(--color-accent)]"
                      onChange={(e) => updateGoal(goal.id, { progress: clampProgress(Number(e.target.value)) })}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => closeGoal(goal.id, "completed", goal)}>
                      Завершить
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => closeGoal(goal.id, "abandoned", goal)}>
                      Отказаться
                    </Button>
                  </div>
                </Card>
              )
            })}
          </div>
        </section>
      ))}

      {active.length === 0 && <Card className="p-8 text-center text-muted">Нет активных целей</Card>}

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Закрытые</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {closed.slice(0, 12).map((goal) => (
              <Card key={goal.id} className="space-y-2 p-4 opacity-80">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{goal.title}</span>
                  <span className="text-xs text-muted">
                    {goal.outcome ? OUTCOME_LABEL[goal.outcome] : goal.status}
                  </span>
                </div>
                {goal.actualResult && <p className="text-xs text-muted">{goal.actualResult}</p>}
                <Meter value={goal.progress} />
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
