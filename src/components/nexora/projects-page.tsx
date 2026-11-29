import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { canSetProjectParent, getProjectDescendantIds, listProjectsNeedingAttention } from "@/lib/nexora/projects-logic"
import { buildDirectionActivity, DIRECTION_COLORS } from "@/lib/nexora/directions-logic"
import { DEFAULT_PROJECT_PROGRESS_WEIGHTS, getProjectProgressMode, projectProgress } from "@/lib/nexora/project-progress"
import { getActiveTaskPriorities, getTaskPriorityLabels, isCancelledStatus as isCancelledTaskStatus, isDoneStatus as isDoneTaskStatus } from "@/lib/nexora/copy"
import type { DirectionColor, ProjectStatus, ProjectProgressMode, ProjectProgressWeights, Priority, Project, Milestone } from "@/lib/nexora/types"
import { Button, Card, Input, Badge, Select, Meter, Textarea } from "./ui"

const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: "Активный",
  on_hold: "На паузе",
  completed: "Завершён",
  cancelled: "Отменён",
}

function newMilestoneId(): string {
  return `stage_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

const KIND_BADGE: Record<string, string> = {
  stale: "Без движения",
  on_hold: "На паузе",
  no_open_tasks: "Без задач",
}

export function ProjectsPage() {
  const projects = useNexora((s) => s.projects)
  const tasks = useNexora((s) => s.tasks)
  const directions = useNexora((s) => s.directions)
  const settings = useNexora((s) => s.settings)
  const addProject = useNexora((s) => s.addProject)
  const updateProject = useNexora((s) => s.updateProject)
  const addDirection = useNexora((s) => s.addDirection)
  const updateDirection = useNexora((s) => s.updateDirection)

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [priority, setPriority] = useState<Priority>("medium")
  const [status, setStatus] = useState<ProjectStatus>("active")
  const [directionId, setDirectionId] = useState("")
  const [startDate, setStartDate] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [progress, setProgress] = useState("")
  const [progressMode, setProgressMode] = useState<ProjectProgressMode>("tasks")
  const [progressWeights, setProgressWeights] = useState<ProjectProgressWeights>({ ...DEFAULT_PROJECT_PROGRESS_WEIGHTS })
  const [nextStep, setNextStep] = useState("")
  const [notes, setNotes] = useState("")
  const [tags, setTags] = useState("")
  const [stages, setStages] = useState<Milestone[]>([])
  const [stageTitle, setStageTitle] = useState("")
  const [stageDueDate, setStageDueDate] = useState("")
  const [parentProjectId, setParentProjectId] = useState("")
  const [historyOpenId, setHistoryOpenId] = useState<string | null>(null)
  const [formError, setFormError] = useState("")

  const [dirTitle, setDirTitle] = useState("")
  const [dirDescription, setDirDescription] = useState("")
  const [dirColor, setDirColor] = useState<DirectionColor>("accent")
  const today = isoDate()

  const active = projects.filter((p) => !p.archived && p.status === "active")
  const closed = projects.filter((p) => !p.archived && (p.status === "completed" || p.status === "cancelled"))
  const archived = projects.filter((p) => p.archived)
  const attention = useMemo(
    () => listProjectsNeedingAttention(projects, tasks, today),
    [projects, tasks, today],
  )
  const directionStats = useMemo(
    () => buildDirectionActivity(directions, projects, tasks, {
      isDoneStatus: (status) => isDoneTaskStatus(status, settings),
      isCancelledStatus: (status) => isCancelledTaskStatus(status, settings),
    }),
    [directions, projects, tasks, settings],
  )
  const priorityOptions = useMemo(() => getActiveTaskPriorities(settings), [settings])
  const priorityLabels = useMemo(() => getTaskPriorityLabels(settings), [settings])
  const excludedParentIds = useMemo(
    () => (editingId ? getProjectDescendantIds(projects, editingId) : new Set<string>()),
    [projects, editingId],
  )
  const currentParentId = projects.find((project) => project.id === editingId)?.parentProjectId
  const parentOptions = projects.filter(
    (project) =>
      (!project.archived || project.id === currentParentId) &&
      project.id !== editingId &&
      !excludedParentIds.has(project.id),
  )

  const resetForm = () => {
    setFormOpen(false)
    setEditingId(null)
    setTitle("")
    setDescription("")
    setPriority("medium")
    setStatus("active")
    setDirectionId("")
    setStartDate("")
    setDueDate("")
    setProgress("")
    setProgressMode("tasks")
    setProgressWeights({ ...DEFAULT_PROJECT_PROGRESS_WEIGHTS })
    setNextStep("")
    setNotes("")
    setTags("")
    setStages([])
    setStageTitle("")
    setStageDueDate("")
    setParentProjectId("")
    setFormError("")
  }

  const openNewProject = () => {
    resetForm()
    setFormOpen(true)
  }

  const beginEdit = (project: Project) => {
    setEditingId(project.id)
    setTitle(project.title)
    setDescription(project.description ?? "")
    setPriority(project.priority)
    setStatus(project.status)
    setDirectionId(project.directionId ?? "")
    setStartDate(project.startDate ?? "")
    setDueDate(project.dueDate ?? "")
    setProgress(project.progress != null ? String(project.progress) : "")
    setProgressMode(getProjectProgressMode(project))
    setProgressWeights({ ...DEFAULT_PROJECT_PROGRESS_WEIGHTS, ...(project.progressWeights ?? {}) })
    setNextStep(project.nextStep ?? "")
    setNotes(project.notes ?? "")
    setTags((project.tags ?? []).join(", "))
    setStages((project.stages ?? []).map((stage) => ({ ...stage })))
    setParentProjectId(project.parentProjectId ?? "")
    setStageTitle("")
    setStageDueDate("")
    setFormError("")
    setFormOpen(true)
  }

  const addStage = () => {
    const name = stageTitle.trim()
    if (!name) return
    setStages((current) => [
      ...current,
      {
        id: newMilestoneId(),
        title: name,
        completed: false,
        dueDate: stageDueDate || undefined,
      },
    ])
    setStageTitle("")
    setStageDueDate("")
  }

  const toggleStage = (stageId: string) => {
    setStages((current) =>
      current.map((stage) =>
        stage.id !== stageId
          ? stage
          : {
              ...stage,
              completed: !stage.completed,
              completedAt: !stage.completed ? new Date().toISOString() : undefined,
            },
      ),
    )
  }

  const handleSaveProject = () => {
    const name = title.trim()
    if (!name) {
      setFormError("Укажите название проекта.")
      return
    }
    if (startDate && dueDate && startDate > dueDate) {
      setFormError("Срок завершения не может быть раньше даты начала.")
      return
    }
    if (parentProjectId && editingId && !canSetProjectParent(projects, editingId, parentProjectId)) {
      setFormError("Нельзя сделать родителем самого себя или собственного подпроекта.")
      return
    }
    if (parentProjectId && !parentOptions.some((project) => project.id === parentProjectId)) {
      setFormError("Выбранный родительский проект недоступен.")
      return
    }

    let manualProgress: number | undefined
    if (progressMode === "manual" && !progress.trim()) {
      setFormError("Для ручного режима укажите прогресс от 0 до 100.")
      return
    }
    if ((progressMode === "manual" || progressMode === "combined") && progress.trim()) {
      manualProgress = Number(progress)
      if (!Number.isFinite(manualProgress) || manualProgress < 0 || manualProgress > 100) {
        setFormError("Ручной вклад должен быть числом от 0 до 100.")
        return
      }
      manualProgress = Math.round(manualProgress)
    }

    const normalizedWeights: ProjectProgressWeights = {
      tasks: Number(progressWeights.tasks),
      stages: Number(progressWeights.stages),
      manual: Number(progressWeights.manual),
    }
    if (progressMode === "combined") {
      const weights = Object.values(normalizedWeights)
      if (weights.some((value) => !Number.isFinite(value) || value < 0 || value > 100) ||
        weights.every((value) => value === 0)) {
        setFormError("Для смешанного расчёта задайте хотя бы один вес от 1 до 100.")
        return
      }
    }

    const tagList = [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))]
    const patch: Partial<Project> = {
      title: name,
      description: description.trim() || undefined,
      priority,
      status,
      directionId: directionId || undefined,
      startDate: startDate || undefined,
      dueDate: dueDate || undefined,
      progress: progressMode === "manual" || progressMode === "combined" ? manualProgress : undefined,
      progressMode,
      progressWeights: progressMode === "combined" ? normalizedWeights : undefined,
      nextStep: nextStep.trim() || undefined,
      notes: notes.trim() || undefined,
      tags: tagList.length ? tagList : undefined,
      stages: stages.length ? stages.map((stage) => ({ ...stage })) : undefined,
      parentProjectId: parentProjectId || undefined,
    }

    if (editingId) {
      updateProject(editingId, patch)
    } else {
      addProject({ ...patch, title: name })
    }
    resetForm()
  }

  const handleAddDirection = () => {
    const name = dirTitle.trim()
    if (!name) return
    addDirection({
      title: name,
      color: dirColor,
      description: dirDescription.trim() || undefined,
    })
    setDirTitle("")
    setDirDescription("")
    setDirColor("accent")
  }

  const openProjects = active.length

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Проекты и направления</h1>
          <p className="mt-1 text-sm text-muted">
            Направления → проекты → задачи. Неактивные проекты не архивируются сами.
          </p>
        </div>
        <Button onClick={openNewProject}>Новый проект</Button>
      </div>

      {formOpen && (
        <Card className="space-y-4 p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-medium">
                {editingId ? "Редактирование проекта" : "Новый проект"}
              </h2>
              <p className="mt-1 text-xs text-muted">
                Основные сведения, сроки, приоритет и следующий шаг
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={resetForm}>Закрыть</Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-muted">Название</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название проекта" />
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
            <div className="space-y-1">
              <label className="text-xs text-muted">Родительский проект</label>
              <Select value={parentProjectId} onChange={(e) => setParentProjectId(e.target.value)}>
                <option value="">Самостоятельный проект</option>
                {parentOptions.map((project) => (
                  <option key={project.id} value={project.id}>{project.title}{project.archived ? " · архив" : ""}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Статус</label>
              <Select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
                {Object.entries(STATUS_LABEL).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Приоритет</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {priorityOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
                {!priorityOptions.some((option) => option.id === priority) && (
                  <option value={priority}>{priorityLabels[priority] ?? priority}</option>
                )}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Дата начала</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Дедлайн</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted">Расчёт прогресса</label>
              <Select value={progressMode} onChange={(e) => setProgressMode(e.target.value as ProjectProgressMode)}>
                <option value="tasks">По связанным задачам</option>
                <option value="stages">По этапам проекта</option>
                <option value="manual">Ручной процент</option>
                <option value="combined">Смешанный расчёт</option>
              </Select>
            </div>
            {(progressMode === "manual" || progressMode === "combined") && (
              <div className="space-y-1">
                <label className="text-xs text-muted">{progressMode === "manual" ? "Ручной прогресс, %" : "Ручной вклад в общий прогресс, %"}</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => setProgress(e.target.value)}
                  placeholder={progressMode === "manual" ? "Например, 40" : "Не учитывать"}
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs text-muted">Метки через запятую</label>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="работа, личное, разработка" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted">Описание</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Какой результат должен получиться?" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted">Следующий шаг</label>
            <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="Самое ближайшее действие" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted">Заметки проекта</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Контекст, ссылки и решения" />
          </div>

          {progressMode === "combined" && (
            <div className="space-y-3 rounded-xl border border-white/10 p-3">
              <div>
                <h3 className="text-sm font-medium">Веса смешанного расчёта</h3>
                <p className="mt-1 text-[11px] text-muted">
                  Доли нормализуются по доступным данным. Если у проекта нет задач или этапов, их вес не уменьшает итоговый процент.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {([
                  ["tasks", "Задачи"],
                  ["stages", "Этапы"],
                  ["manual", "Ручная оценка"],
                ] as const).map(([key, label]) => (
                  <div key={key} className="space-y-1">
                    <label className="text-xs text-muted">{label}, %</label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={String(progressWeights[key])}
                      onChange={(e) => setProgressWeights((current) => ({
                        ...current,
                        [key]: e.target.value === "" ? 0 : Number(e.target.value),
                      }))}
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted">
                По умолчанию: задачи 50, этапы 30, ручная оценка 20. Веса можно менять независимо; сумма не обязана равняться 100.
              </p>
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-white/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Этапы проекта</h3>
                <p className="text-[11px] text-muted">Контрольные шаги и сроки по каждому этапу</p>
              </div>
              <span className="text-xs text-muted">
                {stages.filter((stage) => stage.completed).length}/{stages.length}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <Input value={stageTitle} onChange={(e) => setStageTitle(e.target.value)} placeholder="Название этапа" />
              <Input type="date" value={stageDueDate} onChange={(e) => setStageDueDate(e.target.value)} className="sm:w-40" />
              <Button size="sm" onClick={addStage} disabled={!stageTitle.trim()}>Добавить этап</Button>
            </div>
            {stages.length > 0 ? (
              <ul className="space-y-2">
                {stages.map((stage) => (
                  <li key={stage.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={stage.completed} onChange={() => toggleStage(stage.id)} />
                    <span className={stage.completed ? "min-w-0 flex-1 text-muted line-through" : "min-w-0 flex-1"}>{stage.title}</span>
                    {stage.dueDate && <span className="text-[11px] text-muted">{stage.dueDate}</span>}
                    <button type="button" className="text-xs text-muted hover:text-white" onClick={() => setStages((current) => current.filter((item) => item.id !== stage.id))}>Удалить</button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">Этапы пока не добавлены.</p>
            )}
          </div>

          {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSaveProject}>{editingId ? "Сохранить изменения" : "Создать проект"}</Button>
            <Button variant="ghost" onClick={resetForm}>Отмена</Button>
          </div>
        </Card>
      )}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[15px] font-medium tracking-tight">Направления</h2>
            <p className="text-xs text-muted">Крупные сферы деятельности и их активность</p>
          </div>
          <div className="grid w-full gap-2 sm:max-w-3xl sm:grid-cols-[1fr_1.2fr_auto_auto]">
            <Input value={dirTitle} onChange={(e) => setDirTitle(e.target.value)} placeholder="Новое направление..." />
            <Input value={dirDescription} onChange={(e) => setDirDescription(e.target.value)} placeholder="Описание (необязательно)" />
            <Select value={dirColor} onChange={(e) => setDirColor(e.target.value as DirectionColor)}>
              {DIRECTION_COLORS.map((color) => (
                <option key={color.id} value={color.id}>{color.label}</option>
              ))}
            </Select>
            <Button size="sm" onClick={handleAddDirection}>Добавить</Button>
          </div>
        </div>

        {directionStats.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted">Пока нет направлений — создайте первое</Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {directionStats.map(({ direction, projectCount, openTaskCount, doneTaskCount, taskProgress, projectProgressAvg }) => (
              <Card key={direction.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Input
                    className="font-medium"
                    defaultValue={direction.title}
                    onBlur={(e) => {
                      const next = e.target.value.trim()
                      if (next && next !== direction.title) updateDirection(direction.id, { title: next })
                    }}
                  />
                  <Select
                    value={direction.color}
                    onChange={(e) => updateDirection(direction.id, { color: e.target.value as DirectionColor })}
                    className="w-28 shrink-0"
                  >
                    {DIRECTION_COLORS.map((color) => (
                      <option key={color.id} value={color.id}>{color.label}</option>
                    ))}
                  </Select>
                </div>
                <Input
                  defaultValue={direction.description ?? ""}
                  placeholder="Описание направления"
                  onBlur={(e) => {
                    const next = e.target.value.trim()
                    if (next !== (direction.description ?? "")) updateDirection(direction.id, { description: next || undefined })
                  }}
                />
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-white/50">
                  <div><div className="text-sm font-medium tabular-nums text-white/80">{projectCount}</div><div>проекты</div></div>
                  <div><div className="text-sm font-medium tabular-nums text-white/80">{openTaskCount}</div><div>открыто</div></div>
                  <div><div className="text-sm font-medium tabular-nums text-white/80">{doneTaskCount}</div><div>готово</div></div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-white/40"><span>Задачи</span><span>{taskProgress}%</span></div>
                  <Meter value={taskProgress} />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-white/40"><span>Проекты</span><span>{projectProgressAvg}%</span></div>
                  <Meter value={projectProgressAvg} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {attention.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Требуют внимания</h2>
          <p className="text-xs text-muted">Давно без обновлений, на паузе или без открытых задач. Автоматически ничего не меняем.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attention.map(({ project, kind, reason }) => (
              <Card key={`attn-${project.id}`} className="space-y-3 border-amber-500/20 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{project.title}</div>
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-amber-200/90">
                    {KIND_BADGE[kind] ?? kind}
                  </span>
                </div>
                <p className="text-xs text-muted">{reason}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => beginEdit(project)}>Редактировать</Button>
                  {project.status === "on_hold" ? (
                    <Button size="sm" onClick={() => updateProject(project.id, { status: "active" })}>Возобновить</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => updateProject(project.id, { status: "on_hold" })}>Пауза</Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => updateProject(project.id, {
                      archived: true,
                      status: project.status === "active" ? "on_hold" : project.status,
                    })}
                  >
                    Архивировать
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-medium tracking-tight">Активные проекты</h2>
          <span className="text-xs text-muted">{openProjects}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((project) => {
            const progressValue = projectProgress(project, tasks, {
              isDoneStatus: (status) => isDoneTaskStatus(status, settings),
              isCancelledStatus: (status) => isCancelledTaskStatus(status, settings),
            })
            return (
              <Card key={project.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{project.title}</div>
                    <div className="mt-1 text-xs text-muted">{STATUS_LABEL[project.status]} · {priorityLabels[project.priority] ?? project.priority}</div>
                  </div>
                  <Badge priority={project.priority}>{priorityLabels[project.priority] ?? project.priority}</Badge>
                </div>
                {project.description && <p className="text-sm text-muted">{project.description}</p>}
                {project.parentProjectId && (
                  <p className="text-xs text-muted">
                    Подпроект: {projects.find((item) => item.id === project.parentProjectId)?.title ?? "Родительский проект недоступен"}
                  </p>
                )}
                {project.nextStep && <p className="text-xs text-white/65"><span className="text-muted">Следующий шаг: </span>{project.nextStep}</p>}
                {project.notes && <p className="line-clamp-2 text-xs text-muted">{project.notes}</p>}
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  {project.startDate && <span>Начало: {project.startDate}</span>}
                  {project.dueDate && <span>Дедлайн: {project.dueDate}</span>}
                  {directions.find((direction) => direction.id === project.directionId) && (
                    <span>· {directions.find((direction) => direction.id === project.directionId)!.title}</span>
                  )}
                </div>
                {projects.some((item) => item.parentProjectId === project.id && !item.archived) && (
                  <div className="space-y-1">
                    <p className="text-[11px] text-muted">Подпроекты</p>
                    <ul className="flex flex-wrap gap-1">
                      {projects.filter((item) => item.parentProjectId === project.id && !item.archived).map((child) => (
                        <li key={child.id}>
                          <button
                            type="button"
                            className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-muted hover:text-white"
                            onClick={() => beginEdit(child)}
                          >
                            {child.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {project.tags && project.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {project.tags.map((tag) => <span key={tag} className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-muted">{tag}</span>)}
                  </div>
                )}
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-muted">
                    <span>Прогресс · {{
                      tasks: "по задачам",
                      stages: "по этапам",
                      manual: "вручную",
                      combined: "смешанный",
                    }[getProjectProgressMode(project)]}</span>
                    <span>{progressValue}%</span>
                  </div>
                  <Meter value={progressValue} />
                </div>
                {project.stages && project.stages.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>Этапы</span>
                      <span>{project.stages.filter((stage) => stage.completed).length}/{project.stages.length}</span>
                    </div>
                    <ul className="space-y-1">
                      {project.stages.map((stage) => (
                        <li key={stage.id} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={stage.completed}
                            onChange={() => updateProject(project.id, {
                              stages: project.stages?.map((item) =>
                                item.id !== stage.id
                                  ? item
                                  : {
                                      ...item,
                                      completed: !item.completed,
                                      completedAt: !item.completed ? new Date().toISOString() : undefined,
                                    },
                              ),
                            })}
                          />
                          <span className={stage.completed ? "min-w-0 flex-1 text-muted line-through" : "min-w-0 flex-1"}>{stage.title}</span>
                          {stage.dueDate && <span className="text-[10px] text-muted">{stage.dueDate}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {historyOpenId === project.id && project.history && project.history.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-white/10 p-2">
                    <p className="text-[11px] font-medium text-muted">История проекта</p>
                    <ul className="space-y-1">
                      {project.history.slice(-8).reverse().map((entry, index) => (
                        <li key={`${entry.at}-${index}`} className="text-[10px] text-muted">
                          <span className="mr-2 tabular-nums">{new Date(entry.at).toLocaleString("ru-RU")}</span>
                          {entry.change}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => beginEdit(project)}>Редактировать</Button>
                  {project.history && project.history.length > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => setHistoryOpenId(historyOpenId === project.id ? null : project.id)}>
                      {historyOpenId === project.id ? "Скрыть историю" : "История"}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => updateProject(project.id, { status: "completed" })}>Завершить</Button>
                  <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { status: "on_hold" })}>Пауза</Button>
                  <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { archived: true })}>Архивировать</Button>
                </div>
              </Card>
            )
          })}
        </div>
        {active.length === 0 && <Card className="p-8 text-center text-muted">Нет активных проектов</Card>}
      </section>

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Завершённые и отменённые</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {closed.map((project) => (
              <Card key={project.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{project.title}</p>
                  <p className="text-xs text-muted">{STATUS_LABEL[project.status]}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" onClick={() => beginEdit(project)}>Изменить</Button>
                  <Button size="sm" variant="secondary" onClick={() => updateProject(project.id, { status: "active" })}>Открыть</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {archived.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Архив проектов</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {archived.map((project) => (
              <div key={project.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2">
                <span className="truncate text-sm text-white/60">{project.title}</span>
                <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { archived: false, status: "active" })}>Восстановить</Button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
