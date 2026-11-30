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
  getGoalProgress,
} from "@/lib/nexora/goals-logic"
import type { Goal, Horizon, GoalMeasurementType, Milestone } from "@/lib/nexora/types"
import { Button, Card, Input, Select, Meter, Textarea } from "./ui"

function newGoalMilestoneId(): string {
  return `goal_milestone_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function GoalsPage() {
  const goals = useNexora((s) => s.goals)
  const projects = useNexora((s) => s.projects)
  const directions = useNexora((s) => s.directions)
  const addGoal = useNexora((s) => s.addGoal)
  const updateGoal = useNexora((s) => s.updateGoal)

  const [formOpen, setFormOpen] = useState(false)
  const [historyOpenId, setHistoryOpenId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [horizon, setHorizon] = useState<Horizon>("monthly")
  const [targetDate, setTargetDate] = useState("")
  const [directionId, setDirectionId] = useState("")
  const [projectIds, setProjectIds] = useState<string[]>([])
  const [progress, setProgress] = useState("0")
  const [measurementType, setMeasurementType] = useState<GoalMeasurementType>("qualitative")
  const [targetValue, setTargetValue] = useState("")
  const [currentValue, setCurrentValue] = useState("0")
  const [unit, setUnit] = useState("")
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [milestoneTitle, setMilestoneTitle] = useState("")
  const [milestoneDueDate, setMilestoneDueDate] = useState("")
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
    setMeasurementType("qualitative")
    setTargetValue("")
    setCurrentValue("0")
    setUnit("")
    setMilestones([])
    setMilestoneTitle("")
    setMilestoneDueDate("")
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
    setProgress(String(getGoalProgress(goal)))
    setMeasurementType(goal.measurementType ?? "qualitative")
    setTargetValue(goal.targetValue != null ? String(goal.targetValue) : "")
    setCurrentValue(goal.currentValue != null ? String(goal.currentValue) : "0")
    setUnit(goal.unit ?? "")
    setMilestones((goal.milestones ?? []).map((milestone) => ({ ...milestone })))
    setMilestoneTitle("")
    setMilestoneDueDate("")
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

  const addMilestone = () => {
    const name = milestoneTitle.trim()
    if (!name) return
    setMilestones((current) => [
      ...current,
      {
        id: newGoalMilestoneId(),
        title: name,
        completed: false,
        dueDate: milestoneDueDate || undefined,
      },
    ])
    setMilestoneTitle("")
    setMilestoneDueDate("")
  }

  const toggleMilestone = (milestoneId: string) => {
    setMilestones((current) =>
      current.map((milestone) =>
        milestone.id !== milestoneId
          ? milestone
          : {
              ...milestone,
              completed: !milestone.completed,
              completedAt: !milestone.completed ? new Date().toISOString() : undefined,
            },
      ),
    )
  }

  const handleSaveGoal = () => {
    const name = title.trim()
    if (!name) {
      setFormError("Укажите название цели.")
      return
    }

    const progressValue = Number(progress)
    let target: number | undefined
    let current: number | undefined
    if (measurementType === "quantitative") {
      target = Number(targetValue)
      current = currentValue.trim() ? Number(currentValue) : 0
      if (!Number.isFinite(target) || target <= 0) {
        setFormError("Целевое значение должно быть положительным числом.")
        return
      }
      if (!Number.isFinite(current) || current < 0) {
        setFormError("Текущее значение не может быть отрицательным.")
        return
      }
    } else if (!Number.isFinite(progressValue) || progressValue < 0 || progressValue > 100) {
      setFormError("Прогресс должен быть числом от 0 до 100.")
      return
    }

    const derivedProgress =
      measurementType === "quantitative"
        ? getGoalProgress({
            progress: 0,
            measurementType,
            targetValue: target,
            currentValue: current,
          })
        : clampProgress(progressValue)

    const patch: Partial<Goal> = {
      title: name,
      description: description.trim() || undefined,
      horizon,
      targetDate: targetDate || undefined,
      directionId: directionId || undefined,
      projectIds: projectIds.length ? [...projectIds] : undefined,
      progress: derivedProgress,
      measurementType,
      targetValue: measurementType === "quantitative" ? target : undefined,
      currentValue: measurementType === "quantitative" ? current : undefined,
      unit: measurementType === "quantitative" ? unit.trim() || undefined : undefined,
      milestones: milestones.length ? milestones.map((milestone) => ({ ...milestone })) : undefined,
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

  const renderGoalHistory = (goal: Goal) => {
    const isOpen = historyOpenId === goal.id
    const historyCount = goal.history?.length ?? 0
    return (
      <div className="space-y-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setHistoryOpenId(isOpen ? null : goal.id)}
          aria-expanded={isOpen}
        >
          {isOpen ? "Скрыть историю" : `История изменений · ${historyCount}`}
        </Button>
        {isOpen && (
          <div className="rounded-lg border border-white/10 p-3">
            {historyCount === 0 ? (
              <p className="text-xs text-muted">История начнёт заполняться после создания цели и её изменений.</p>
            ) : (
              <ul className="space-y-2">
                {goal.history!.slice(-8).reverse().map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="text-xs text-muted">
                    <span className="mr-2 tabular-nums">{new Date(entry.at).toLocaleString("ru-RU")}</span>
                    {entry.change}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    )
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
              <label className="text-xs text-muted">Тип цели</label>
              <Select value={measurementType} onChange={(e) => setMeasurementType(e.target.value as GoalMeasurementType)}>
                <option value="qualitative">Качественная</option>
                <option value="quantitative">Количественная</option>
              </Select>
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
            {measurementType === "quantitative" ? (
              <>
                <div className="space-y-1">
                  <label className="text-xs text-muted">Текущее значение</label>
                  <Input type="number" min={0} step="any" value={currentValue} onChange={(e) => setCurrentValue(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted">Целевое значение</label>
                  <Input type="number" min={0.01} step="any" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted">Единица измерения</label>
                  <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="км, страниц, часов..." />
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <label className="text-xs text-muted">Прогресс, %</label>
                <Input type="number" min={0} max={100} value={progress} onChange={(e) => setProgress(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs text-muted">Фактический результат</label>
              <Input value={actualResult} onChange={(e) => setActualResult(e.target.value)} placeholder="Что получилось на практике" />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted">Заметки</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="План, ограничения, промежуточные выводы" />
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Этапы / контрольные точки</h3>
                <p className="text-[11px] text-muted">Отмечайте промежуточные результаты по мере выполнения</p>
              </div>
              <span className="text-xs text-muted">
                {milestones.filter((milestone) => milestone.completed).length}/{milestones.length}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <Input value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} placeholder="Название контрольной точки" />
              <Input type="date" value={milestoneDueDate} onChange={(e) => setMilestoneDueDate(e.target.value)} className="sm:w-40" />
              <Button size="sm" onClick={addMilestone} disabled={!milestoneTitle.trim()}>Добавить</Button>
            </div>
            {milestones.length > 0 ? (
              <ul className="space-y-2">
                {milestones.map((milestone) => (
                  <li key={milestone.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={milestone.completed} onChange={() => toggleMilestone(milestone.id)} />
                    <span className={milestone.completed ? "min-w-0 flex-1 text-muted line-through" : "min-w-0 flex-1"}>{milestone.title}</span>
                    {milestone.dueDate && <span className="text-[11px] text-muted">{milestone.dueDate}</span>}
                    <button type="button" className="text-xs text-muted hover:text-white" onClick={() => { if (window.confirm(`Удалить этап «${milestone.title}»?`)) setMilestones((items) => items.filter((item) => item.id !== milestone.id)) }}>Удалить</button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">Контрольные точки пока не добавлены.</p>
            )}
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
              const progressValue = getGoalProgress(goal)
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
                      <span className="tabular-nums">{progressValue}%</span>
                    </div>
                    {goal.measurementType === "quantitative" ? (
                      <div className="space-y-2">
                        <Meter value={progressValue} />
                        <div className="flex items-center gap-2 text-xs text-muted">
                          <span>{goal.currentValue ?? 0} / {goal.targetValue ?? 0}{goal.unit ? ` ${goal.unit}` : ""}</span>
                        </div>
                        <Input
                          key={`${goal.id}-${goal.currentValue ?? 0}`}
                          type="number"
                          min={0}
                          step="any"
                          defaultValue={goal.currentValue ?? 0}
                          aria-label={`Текущее значение цели ${goal.title}`}
                          onBlur={(e) => {
                            const value = Number(e.target.value)
                            if (!Number.isFinite(value) || value < 0) return
                            const nextProgress = getGoalProgress({ ...goal, currentValue: value })
                            updateGoal(goal.id, { currentValue: value, progress: nextProgress })
                          }}
                        />
                      </div>
                    ) : (
                      <>
                        <Meter value={progressValue} />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={progressValue}
                          className="mt-2 w-full accent-[var(--color-accent)]"
                          aria-label={`Прогресс цели ${goal.title}`}
                          onChange={(e) => updateGoal(goal.id, { progress: clampProgress(Number(e.target.value)) })}
                        />
                      </>
                    )}
                  </div>
                  {goal.milestones && goal.milestones.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-muted">
                        <span>Контрольные точки</span>
                        <span>{goal.milestones.filter((milestone) => milestone.completed).length}/{goal.milestones.length}</span>
                      </div>
                      <ul className="space-y-1">
                        {goal.milestones.map((milestone) => (
                          <li key={milestone.id} className="flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={milestone.completed}
                              onChange={() => updateGoal(goal.id, {
                                milestones: goal.milestones?.map((item) =>
                                  item.id !== milestone.id
                                    ? item
                                    : {
                                        ...item,
                                        completed: !item.completed,
                                        completedAt: !item.completed ? new Date().toISOString() : undefined,
                                      },
                                ),
                              })}
                            />
                            <span className={milestone.completed ? "min-w-0 flex-1 text-muted line-through" : "min-w-0 flex-1"}>{milestone.title}</span>
                            {milestone.dueDate && <span className="text-[10px] text-muted">{milestone.dueDate}</span>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="text-xs text-muted">Фактический результат</label>
                    <Input
                      defaultValue={goal.actualResult ?? ""}
                      placeholder="Заполните перед закрытием или после"
                      onBlur={(e) => saveActualResult(goal, e.target.value)}
                    />
                  </div>
                  {goal.notes && <p className="text-xs text-muted">Заметки: {goal.notes}</p>}
                  {renderGoalHistory(goal)}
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
                {renderGoalHistory(goal)}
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
