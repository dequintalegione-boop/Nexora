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
import type { Goal, Horizon } from "@/lib/nexora/types"
import { Button, Card, Input, Select, Meter, Textarea } from "./ui"

export function GoalsPage() {
  const goals = useNexora((s) => s.goals)
  const projects = useNexora((s) => s.projects)
  const directions = useNexora((s) => s.directions)
  const addGoal = useNexora((s) => s.addGoal)
  const updateGoal = useNexora((s) => s.updateGoal)

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [horizon, setHorizon] = useState<Horizon>("monthly")
  const [targetDate, setTargetDate] = useState("")
  const [directionId, setDirectionId] = useState("")
  const [projectIds, setProjectIds] = useState<string[]>([])
  const [progress, setProgress] = useState("0")
  const [notes, setNotes] = useState("")
  const [actualResult, setActualResult] = useState("")
  const [formError, setFormError] = useState("")
  const today = isoDate()

  const active = goals.filter((goal) => !goal.archived && goal.status === "active")
  const closed = goals.filter((goal) => !goal.archived && goal.status !== "active")
  const groups = useMemo(() => groupGoalsByHorizon(active), [active])
  const overdueCount = active.filter((goal) => isGoalOverdue(goal, today)).length
  const linkedProjects = projects.filter((project) => !project.archived)

  const resetForm = () => {
    setFormOpen(false)
    setEditingId(null)
    setTitle("")
    setDescription("")
    setHorizon("monthly")
    setTargetDate("")
    setDirectionId("")
    setProjectIds([])
    setProgress("0")
    setNotes("")
    setActualResult("")
    setFormError("")
  }

  const openNewGoal = () => {
    resetForm()
    setFormOpen(true)
  }

  const beginEdit = (goal: Goal) => {
    setEditingId(goal.id)
    setTitle(goal.title)
    setDescription(goal.description ?? "")
    setHorizon(goal.horizon)
    setTargetDate(goal.targetDate ?? "")
    setDirectionId(goal.directionId ?? "")
    setProjectIds([...(goal.projectIds ?? [])])
    setProgress(String(goal.progress ?? 0))
    setNotes(goal.notes ?? "")
    setActualResult(goal.actualResult ?? "")
    setFormError("")
    setFormOpen(true)
  }

  const toggleProject = (id: string) => {
    setProjectIds((current) =>
      current.includes(id) ? current.filter((projectId) => projectId !== id) : [...current, id],
    )
  }

  const handleSaveGoal = () => {
    const name = title.trim()
    if (!name) {
      setFormError("Укажите название цели.")
      return
    }
    const progressValue = Number(progress)
    if (!Number.isFinite(progressValue) || progressValue < 0 || progressValue > 100) {
      setFormError("Прогресс должен быть числом от 0 до 100.")
      return
    }

    const patch: Partial<Goal> = {
      title: name,
      description: description.trim() || undefined,
      horizon,
      targetDate: targetDate || undefined,
      directionId: directionId || undefined,
      projectIds: projectIds.length ? [...projectIds] : undefined,
      progress: clampProgress(progressValue),
      notes: notes.trim() || undefined,
      actualResult: actualResult.trim() || undefined,
    }

    if (editingId) {
      updateGoal(editingId, patch)
    } else {
      addGoal({ ...patch, title: name, status: "active" })
    }
    resetForm()
  }

  const closeGoal = (goal: Goal, status: "completed" | "abandoned") => {
    const outcome = defaultOutcomeForClose(goal, status, today)
    updateGoal(goal.id, { status, outcome })
  }

  const saveActualResult = (goal: Goal, value: string) => {
    const next = value.trim() || undefined
    if (next !== goal.actualResult) updateGoal(goal.id, { actualResult: next })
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
        <Button onClick={openNewGoal}>Новая цель</Button>
      </div>

      {formOpen && (
        <Card className="space-y-4 p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-medium">
                {editingId ? "Редактирование цели" : "Новая цель"}
              </h2>
              <p className="mt-1 text-xs text-muted">
                Опишите желаемый результат, срок и проекты, которые к нему ведут
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={resetForm}>Закрыть</Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-muted">Название</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Чего хочется достичь?" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Горизонт</label>
              <Select value={horizon} onChange={(e) => setHorizon(e.target.value as Horizon)}>
                {Object.entries(HORIZON_LABEL).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Целевая дата</label>
              <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Направление</label>
              <Select value={directionId} onChange={(e) => setDirectionId(e.target.value)}>
                <option value="">Без направления</option>
                {directions.map((direction) => (
                  <option key={direction.id} value={direction.id}>{direction.title}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <label className="text-xs text-muted">Описание результата</label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Как поймёте, что цель достигнута?" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-muted">Связанные проекты</label>
              <span className="text-[11px] text-muted">{projectIds.length} выбрано</span>
            </div>
            {linkedProjects.length === 0 ? (
              <p className="text-xs text-muted">Сначала создайте проект — его можно будет привязать к цели.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {linkedProjects.map((project) => (
                  <label key={project.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={projectIds.includes(project.id)}
                      onChange={() => toggleProject(project.id)}
                    />
                    <span className="min-w-0 flex-1 truncate">{project.title}</span>
                    {project.status !== "active" && <span className="text-[10px] text-muted">{project.status}</span>}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-muted">Прогресс, %</label>
              <Input type="number" min={0} max={100} value={progress} onChange={(e) => setProgress(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Фактический результат</label>
              <Input value={actualResult} onChange={(e) => setActualResult(e.target.value)} placeholder="Что получилось на практике" />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted">Заметки</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="План, ограничения, промежуточные выводы" />
          </div>

          {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSaveGoal}>{editingId ? "Сохранить изменения" : "Создать цель"}</Button>
            <Button variant="ghost" onClick={resetForm}>Отмена</Button>
          </div>
        </Card>
      )}

      {groups.map(({ horizon: groupHorizon, goals: list }) => (
        <section key={groupHorizon} className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">{HORIZON_LABEL[groupHorizon]}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((goal) => {
              const overdue = isGoalOverdue(goal, today)
              const direction = directions.find((item) => item.id === goal.directionId)
              const goalProjects = linkedProjects.filter((project) => goal.projectIds?.includes(project.id))
              return (
                <Card key={goal.id} className={`space-y-3 p-4 ${overdue ? "border-amber-500/25" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{goal.title}</div>
                      <div className="mt-1 text-xs text-muted">
                        {HORIZON_LABEL[goal.horizon]}
                        {direction ? ` · ${direction.title}` : ""}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => beginEdit(goal)}>Изменить</Button>
                  </div>
                  {goal.description && <p className="text-sm text-muted">{goal.description}</p>}
                  {goal.targetDate && (
                    <p className={`text-xs ${overdue ? "text-amber-300" : "text-muted"}`}>
                      Срок {goal.targetDate.slice(0, 10)}{overdue ? " · просрочена" : ""}
                    </p>
                  )}
                  {goalProjects.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {goalProjects.map((project) => (
                        <span key={project.id} className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-muted">{project.title}</span>
                      ))}
                    </div>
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
                      aria-label={`Прогресс цели ${goal.title}`}
                      onChange={(e) => updateGoal(goal.id, { progress: clampProgress(Number(e.target.value)) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted">Фактический результат</label>
                    <Input
                      defaultValue={goal.actualResult ?? ""}
                      placeholder="Заполните перед закрытием или после"
                      onBlur={(e) => saveActualResult(goal, e.target.value)}
                    />
                  </div>
                  {goal.notes && <p className="text-xs text-muted">Заметки: {goal.notes}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => closeGoal(goal, "completed")}>Завершить</Button>
                    <Button size="sm" variant="ghost" onClick={() => closeGoal(goal, "abandoned")}>Отказаться</Button>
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
            {closed.slice(0, 20).map((goal) => (
              <Card key={goal.id} className="space-y-2 p-4 opacity-90">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{goal.title}</span>
                  <span className="text-xs text-muted">{goal.outcome ? OUTCOME_LABEL[goal.outcome] : goal.status}</span>
                </div>
                {goal.actualResult && <p className="text-xs text-muted">{goal.actualResult}</p>}
                <Meter value={goal.progress} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => beginEdit(goal)}>Редактировать</Button>
                  <Button size="sm" variant="secondary" onClick={() => updateGoal(goal.id, { status: "active", outcome: undefined })}>Возобновить</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
