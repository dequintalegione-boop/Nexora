import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { canSetProjectParent, getProjectDescendantIds } from "@/lib/nexora/projects-logic"
import { buildDirectionActivity, DIRECTION_COLORS } from "@/lib/nexora/directions-logic"
import { DEFAULT_PROJECT_PROGRESS_WEIGHTS, getProjectProgressMode, projectProgress } from "@/lib/nexora/project-progress"
import { getActiveTaskPriorities, getTaskPriorityLabels, isCancelledStatus as isCancelledTaskStatus, isDoneStatus as isDoneTaskStatus } from "@/lib/nexora/copy"
import type { DirectionColor, ProjectStatus, ProjectProgressMode, ProjectProgressWeights, Priority, Project, Milestone, ProjectJournalEntry } from "@/lib/nexora/types"
import { Button, Card, Input, Badge, Select, Meter, Textarea } from "./ui"
import { ProjectFinanceSummary } from "./project-finance-summary"

const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: "Активный",
  on_hold: "На паузе",
  completed: "Завершён",
  cancelled: "Отменён",
}

function projectIdFromHash(hash: string): string | null {
  const match = hash.match(/^#?project-(.+)$/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

function newMilestoneId(): string {
  return `stage_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function ProjectsPage() {
  const projects = useNexora((s) => s.projects)
  const tasks = useNexora((s) => s.tasks)
  const sessions = useNexora((s) => s.sessions)
  const directions = useNexora((s) => s.directions)
  const settings = useNexora((s) => s.settings)
  const addProject = useNexora((s) => s.addProject)
  const updateProject = useNexora((s) => s.updateProject)
  const addTask = useNexora((s) => s.addTask)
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
  const [journalDraft, setJournalDraft] = useState("")
  const [journalDate, setJournalDate] = useState(isoDate())
  const [directionEditMode, setDirectionEditMode] = useState(false)
  const [taskFormOpen, setTaskFormOpen] = useState(false)
  const [taskDraft, setTaskDraft] = useState("")
  const [directionFormOpen, setDirectionFormOpen] = useState(false)

  const [dirTitle, setDirTitle] = useState("")
  const [dirDescription, setDirDescription] = useState("")
  const [dirColor, setDirColor] = useState<DirectionColor>("accent")
  const today = isoDate()

  const navigate = useNavigate()
  const hash = useRouterState({ select: (state) => state.location.hash })
  const [selectedDirectionId, setSelectedDirectionId] = useState<string | null>(null)
  const projectId = projectIdFromHash(hash)
  const selectedEntity = projectId
    ? { type: "project" as const, id: projectId }
    : selectedDirectionId ? { type: "direction" as const, id: selectedDirectionId } : null

  useEffect(() => {
    if (projectId) setSelectedDirectionId(null)
  }, [projectId])

  useEffect(() => {
    setJournalDraft("")
    setJournalDate(isoDate())
    setDirectionEditMode(false)
    setTaskFormOpen(false)
    setTaskDraft("")
  }, [projectId, selectedDirectionId])

  const setProjectHash = (nextHash: string) => {
    void navigate({ to: "/projects", hash: nextHash, replace: true, hashScrollIntoView: false, resetScroll: false })
  }
  const openEntity = (entity: { type: "project" | "direction"; id: string }) => {
    if (entity.type === "project") {
      setSelectedDirectionId(null)
      setProjectHash("project-" + encodeURIComponent(entity.id))
    } else {
      setSelectedDirectionId(entity.id)
      if (projectId) setProjectHash("")
    }
  }
  const closeEntity = () => {
    setSelectedDirectionId(null)
    if (projectId) setProjectHash("")
  }

  const active = projects.filter((p) => !p.archived && p.status === "active")
  const closed = projects.filter((p) => !p.archived && (p.status === "completed" || p.status === "cancelled"))
  const archived = projects.filter((p) => p.archived)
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
  const selectedProject = selectedEntity?.type === "project" ? projects.find((item) => item.id === selectedEntity.id) : undefined
  const selectedDirection = selectedEntity?.type === "direction" ? directions.find((item) => item.id === selectedEntity.id) : undefined
  const selectedDirectionStats = selectedDirection ? directionStats.find((item) => item.direction.id === selectedDirection.id) : undefined
  const selectedProjectTasks = selectedProject ? tasks.filter((task) => !task.archived && (task.projectId === selectedProject.id || task.projectIds?.includes(selectedProject.id))) : []
  const selectedDirectionProjects = selectedDirection ? projects.filter((project) => project.directionId === selectedDirection.id && !project.archived) : []
  const selectedDirectionProjectList = selectedDirection ? projects.filter((project) => project.directionId === selectedDirection.id) : []
  const selectedEntityTaskIds = new Set((selectedProject ? selectedProjectTasks : selectedDirectionProjects.flatMap((project) => tasks.filter((task) => task.projectId === project.id || task.projectIds?.includes(project.id)))).map((task) => task.id))
  const selectedEntityProjectIds = new Set(selectedProject ? [selectedProject.id] : selectedDirectionProjects.map((project) => project.id))
  const selectedTimeMinutes = sessions
    .filter((session) => session.kind !== "break" && (
      (session.projectId && selectedEntityProjectIds.has(session.projectId)) ||
      (session.taskId && selectedEntityTaskIds.has(session.taskId))
    ))
    .reduce((sum, session) => sum + session.durationMinutes, 0)
  const selectedEntityJournal = selectedProject?.journal ?? selectedDirection?.journal ?? []
  const addTaskForSelectedProject = () => {
    const taskTitle = taskDraft.trim()
    if (!selectedProject || !taskTitle) return
    addTask({ title: taskTitle, projectId: selectedProject.id, directionId: selectedProject.directionId })
    setTaskDraft("")
    setTaskFormOpen(false)
  }

  const addJournalEntry = () => {
    const text = journalDraft.trim()
    if (!text || !selectedEntity) return
    const entry: ProjectJournalEntry = { id: "journal_" + Date.now().toString(36), date: journalDate || today, text, createdAt: new Date().toISOString() }
    if (selectedEntity.type === "project" && selectedProject) updateProject(selectedProject.id, { journal: [...(selectedProject.journal ?? []), entry] })
    if (selectedEntity.type === "direction" && selectedDirection) updateDirection(selectedDirection.id, { journal: [...(selectedDirection.journal ?? []), entry] })
    setJournalDraft("")
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Проекты и направления</h1>
          <p className="mt-1 text-sm text-muted">
            Направления → проекты → задачи. Неактивные проекты не архивируются сами.
          </p>
        </div>
        <div className="flex flex-wrap gap-2"><Button onClick={openNewProject}>Новый проект</Button><Button size="sm" variant="secondary" className="bg-[#20252b] text-white/85 hover:bg-[#292f36]" onClick={() => setDirectionFormOpen((value) => !value)}>{directionFormOpen ? "Скрыть форму" : "Добавить направление"}</Button></div>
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
                    <button type="button" className="text-xs text-muted hover:text-white" onClick={() => { if (window.confirm(`Удалить этап «${stage.title}»?`)) setStages((current) => current.filter((item) => item.id !== stage.id)) }}>Удалить</button>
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
          {directionFormOpen && <div className="grid w-full min-w-0 gap-2 rounded-xl border border-white/10 bg-[#151a20] p-3 sm:max-w-3xl sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto_auto]">
            <Input value={dirTitle} onChange={(e) => setDirTitle(e.target.value)} placeholder="Новое направление..." />
            <Input value={dirDescription} onChange={(e) => setDirDescription(e.target.value)} placeholder="Описание (необязательно)" />
            <Select value={dirColor} onChange={(e) => setDirColor(e.target.value as DirectionColor)}>
              {DIRECTION_COLORS.map((color) => (
                <option key={color.id} value={color.id}>{color.label}</option>
              ))}
            </Select>
            <Button size="sm" onClick={() => { handleAddDirection(); setDirectionFormOpen(false) }}>Добавить</Button>
          </div>}
        </div>

        {directionStats.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted">Пока нет направлений — создайте первое</Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {directionStats.map(({ direction, projectCount, openTaskCount, doneTaskCount, taskProgress, projectProgressAvg }) => (
              <Card key={direction.id} role="button" tabIndex={0} onClick={() => openEntity({ type: "direction", id: direction.id })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openEntity({ type: "direction", id: direction.id }) } }} className="min-w-0 cursor-pointer space-y-3 overflow-hidden p-4 transition-colors hover:border-white/20 hover:bg-white/[0.035]">
                <div className="flex min-w-0 items-center justify-between gap-2"><div className="min-w-0 truncate font-medium">{direction.title}</div><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: direction.color === "ok" ? "#4ade80" : direction.color === "warn" ? "#fbbf24" : "var(--color-accent)" }} /></div>
                {direction.description && <p className="line-clamp-2 break-words text-xs text-muted">{direction.description}</p>}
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
              <Card key={project.id} role="button" tabIndex={0} onClick={() => openEntity({ type: "project", id: project.id })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openEntity({ type: "project", id: project.id }) } }} className="min-w-0 cursor-pointer space-y-3 overflow-hidden p-4 transition-colors hover:border-white/20 hover:bg-white/[0.025]">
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
                            onClick={(event) => { event.stopPropagation(); beginEdit(child) }}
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
                            onClick={(event) => event.stopPropagation()}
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
                    <Button size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); setHistoryOpenId(historyOpenId === project.id ? null : project.id) }}>
                      {historyOpenId === project.id ? "Скрыть историю" : "История"}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); updateProject(project.id, { status: "completed" }) }}>Завершить</Button>
                  <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { status: "on_hold" })}>Пауза</Button>
                  <Button size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); updateProject(project.id, { archived: true }) }}>Архивировать</Button>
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
              <Card key={project.id} role="button" tabIndex={0} onClick={() => openEntity({ type: "project", id: project.id })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openEntity({ type: "project", id: project.id }) } }} className="min-w-0 cursor-pointer flex items-center justify-between gap-3 p-3 hover:border-white/20">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{project.title}</p>
                  <p className="text-xs text-muted">{STATUS_LABEL[project.status]}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); beginEdit(project) }}>Изменить</Button>
                  <Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); updateProject(project.id, { status: "active" }); openEntity({ type: "project", id: project.id }) }}>Открыть</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}


      {selectedEntity && (selectedProject || selectedDirection) && createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#05080b] p-3 md:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) closeEntity() }}>
          <section key={selectedEntity.id} role="dialog" aria-modal="true" aria-label={selectedProject?.title ?? selectedDirection?.title} className="max-h-full w-full max-w-5xl min-w-0 overflow-y-auto overscroll-contain rounded-2xl border border-white/12 bg-[#11171d] p-4 text-white shadow-2xl md:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="mb-1 text-[10px] uppercase tracking-[.16em] text-white/40">{selectedProject ? "Проект" : "Направление"}</p><h2 className="break-words text-xl font-semibold tracking-tight md:text-2xl">{selectedProject?.title ?? selectedDirection?.title}</h2><p className="mt-1 text-xs text-white/45">{selectedProject ? STATUS_LABEL[selectedProject.status] : selectedDirection?.description || "Сфера деятельности"}</p></div><div className="flex shrink-0 items-center gap-2">{selectedProject ? <Button size="sm" variant="secondary" onClick={() => { closeEntity(); beginEdit(selectedProject) }}>Редактировать</Button> : <Button size="sm" variant={directionEditMode ? "primary" : "secondary"} onClick={() => setDirectionEditMode((value) => !value)}>{directionEditMode ? "Готово" : "Режим редактирования"}</Button>}<Button size="sm" variant="ghost" onClick={closeEntity}>Закрыть</Button></div></div>
            {selectedDirection && directionEditMode && <div className="mb-5 grid gap-2 rounded-xl border border-white/10 bg-[#1a2027] p-3 sm:grid-cols-2"><label className="space-y-1 text-xs text-white/55">Название<Input value={selectedDirection.title} onChange={(event) => updateDirection(selectedDirection.id, { title: event.target.value })} /></label><label className="space-y-1 text-xs text-white/55">Цвет<Select value={selectedDirection.color} onChange={(event) => updateDirection(selectedDirection.id, { color: event.target.value as DirectionColor })}>{DIRECTION_COLORS.map((color) => <option key={color.id} value={color.id}>{color.label}</option>)}</Select></label><label className="space-y-1 text-xs text-white/55 sm:col-span-2">Описание<Textarea rows={2} value={selectedDirection.description ?? ""} onChange={(event) => updateDirection(selectedDirection.id, { description: event.target.value })} /></label></div>}
            <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-[#1a2027] p-3"><p className="text-[11px] text-white/45">Проекты</p><p className="mt-1 text-2xl font-semibold tabular-nums">{selectedProject ? 1 : selectedDirectionProjects.length}</p></div><div className="rounded-xl border border-white/10 bg-[#1a2027] p-3"><p className="text-[11px] text-white/45">Задачи · открыто / всего</p><p className="mt-1 text-2xl font-semibold tabular-nums">{selectedProject ? selectedProjectTasks.filter((task) => !isDoneTaskStatus(task.status, settings)).length : selectedDirectionStats?.openTaskCount ?? 0}<span className="text-sm font-normal text-white/40"> / {selectedProject ? selectedProjectTasks.length : (selectedDirectionStats?.openTaskCount ?? 0) + (selectedDirectionStats?.doneTaskCount ?? 0)}</span></p></div><div className="rounded-xl border border-white/10 bg-[#1a2027] p-3"><p className="text-[11px] text-white/45">Уделено времени</p><p className="mt-1 text-2xl font-semibold tabular-nums">{Math.floor(selectedTimeMinutes / 60)} ч {selectedTimeMinutes % 60} м</p></div></div>
            {selectedProject?.description && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-white/65">{selectedProject.description}</p>}
            {selectedProject?.nextStep && <div className="mt-4 rounded-xl border border-[var(--color-accent)]/20 bg-[var(--color-accent)]/[0.06] p-3"><p className="text-[10px] uppercase tracking-wider text-white/40">Следующий шаг</p><p className="mt-1 text-sm">{selectedProject.nextStep}</p></div>}
            {selectedProject?.notes && <div className="mt-4 rounded-xl border border-white/10 bg-[#1a2027] p-3"><p className="mb-1 text-[10px] uppercase tracking-wider text-white/40">Заметки проекта</p><p className="whitespace-pre-wrap text-sm text-white/70">{selectedProject.notes}</p></div>}
            {selectedProject?.tags?.length ? <div className="mt-3 flex flex-wrap gap-1">{selectedProject.tags.map((tag) => <span key={tag} className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] text-white/55">{tag}</span>)}</div> : null}
            {selectedProject?.stages?.length ? <div className="mt-4 rounded-xl border border-white/10 bg-[#1a2027] p-3"><div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium text-white/70">Этапы проекта</p><span className="text-[10px] text-white/40">{selectedProject.stages.filter((stage) => stage.completed).length} из {selectedProject.stages.length}</span></div><div className="space-y-2">{selectedProject.stages.map((stage) => <div key={stage.id} className="flex items-center gap-2 text-xs"><span className={stage.completed ? "text-emerald-400" : "text-white/35"}>{stage.completed ? "✓" : "○"}</span><span className={stage.completed ? "flex-1 text-white/40 line-through" : "flex-1 text-white/70"}>{stage.title}</span>{stage.dueDate && <span className="text-[10px] text-white/35">{stage.dueDate}</span>}</div>)}</div></div> : null}
            {selectedProject && <div className="mt-4 flex flex-wrap gap-2 text-xs text-white/50">{selectedProject.startDate && <span>Начало: {selectedProject.startDate}</span>}{selectedProject.dueDate && <span>Дедлайн: {selectedProject.dueDate}</span>}{selectedProject.priority && <span>Приоритет: {priorityLabels[selectedProject.priority] ?? selectedProject.priority}</span>}</div>}
            {selectedDirection && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-semibold">Проекты направления</h3>
                {selectedDirectionProjectList.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {selectedDirectionProjectList.map((project) => {
                      const projectTasks = tasks.filter((task) =>
                        !task.archived && !task.deletedAt &&
                        (task.projectId === project.id || task.projectIds?.includes(project.id)),
                      )
                      const done = projectTasks.filter((task) => isDoneTaskStatus(task.status, settings)).length
                      const progress = projectProgress(project, projectTasks, {
                        isDoneStatus: (status) => isDoneTaskStatus(status, settings),
                        isCancelledStatus: (status) => isCancelledTaskStatus(status, settings),
                      })
                      return (
                        <button
                          key={project.id}
                          type="button"
                          className="min-w-0 space-y-2 rounded-xl border border-white/10 bg-[#1a2027] p-3 text-left hover:bg-[#252d35]"
                          onClick={() => openEntity({ type: "project", id: project.id })}
                        >
                          <span className="block break-words text-sm font-semibold">{project.title}</span>
                          <span className="block text-xs text-white/55">
                            {project.archived ? "Архив · " : ""}{STATUS_LABEL[project.status]} · {priorityLabels[project.priority] ?? project.priority}
                          </span>
                          {project.description && <span className="line-clamp-2 break-words text-xs text-white/65">{project.description}</span>}
                          <span className="block text-xs text-white/55">
                            Задачи: {done} из {projectTasks.length} выполнено · Прогресс: {progress}%
                          </span>
                          {project.dueDate && <span className="block text-xs text-white/55">Срок: {project.dueDate.split("-").reverse().join(".")}</span>}
                        </button>
                      )
                    })}
                  </div>
                ) : <p className="text-xs text-white/35">В этом направлении пока нет проектов.</p>}
              </div>
            )}
            <div className="mt-6 border-t border-white/10 pt-5"><div className="mb-3"><h3 className="text-sm font-semibold">Журнал работы</h3><p className="mt-1 text-xs text-white/40">Записывай результаты, идеи, решения и мысли по ходу работы</p></div><div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><label className="text-xs text-white/45">Дата записи<Input type="date" value={journalDate} onChange={(event) => setJournalDate(event.target.value)} className="mt-1 w-44" /></label></div><Textarea value={journalDraft} onChange={(event) => setJournalDraft(event.target.value)} rows={3} placeholder="Что сделал, к чему пришёл, что заметил…" /><div className="flex justify-end"><Button size="sm" onClick={addJournalEntry} disabled={!journalDraft.trim()}>Добавить запись</Button></div></div>{selectedEntityJournal.length ? <ol className="mt-4 space-y-3">{[...selectedEntityJournal].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).map((entry) => <li key={entry.id} className="rounded-xl border border-white/10 bg-[#1a2027] p-3"><p className="mb-1 text-[10px] tabular-nums text-white/40">{new Date(entry.date + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</p><p className="whitespace-pre-wrap text-sm leading-relaxed text-white/80">{entry.text}</p></li>)}</ol> : <p className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-white/35">Записей пока нет — добавь первую заметку.</p>}</div>
            {(selectedProject?.history ?? selectedDirection?.history ?? []).length > 0 && <div className="mt-6 border-t border-white/10 pt-5"><h3 className="mb-3 text-sm font-semibold">История изменений</h3><ol className="space-y-2">{[...(selectedProject?.history ?? selectedDirection?.history ?? [])].slice().reverse().map((entry, index) => <li key={entry.at + "-" + index} className="rounded-lg bg-[#1a2027] px-3 py-2"><p className="text-[10px] text-white/40">{new Date(entry.at).toLocaleString("ru-RU")}</p><p className="mt-1 text-xs text-white/75">{entry.change}</p></li>)}</ol></div>}
            <ProjectFinanceSummary projectId={selectedProject?.id} directionId={selectedDirection?.id} />
            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Связанные задачи</h3>
                {selectedProject && <Button size="sm" variant="secondary" onClick={() => setTaskFormOpen((open) => !open)}>{taskFormOpen ? "Отмена" : "Добавить задачу по проекту"}</Button>}
              </div>
              {selectedProject && taskFormOpen && <form className="mb-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); addTaskForSelectedProject() }}>
                <Input autoFocus value={taskDraft} onChange={(event) => setTaskDraft(event.target.value)} placeholder="Название задачи…" className="min-w-0 flex-1" />
                <Button size="sm" type="submit" disabled={!taskDraft.trim()}>Добавить</Button>
              </form>}
              {(selectedProject ? selectedProjectTasks : tasks.filter((task) => selectedDirectionProjects.some((project) => task.projectId === project.id || project.id && task.projectIds?.includes(project.id)))).slice(0,8).map((task) => <div key={task.id} className="flex items-center justify-between gap-3 border-b border-white/[0.06] py-2 text-xs"><span className="min-w-0 truncate">{task.title}</span><span className="shrink-0 text-white/40">{task.status}</span></div>)}
              {(selectedProject ? selectedProjectTasks : tasks.filter((task) => selectedDirectionProjects.some((project) => task.projectId === project.id || project.id && task.projectIds?.includes(project.id)))).length === 0 && <p className="text-xs text-white/35">Задач пока нет.</p>}
            </div>
          </section>
        </div>,
        document.body,
      )}
      {archived.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Архив проектов</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {archived.map((project) => (
              <div key={project.id} role="button" tabIndex={0} onClick={() => openEntity({ type: "project", id: project.id })} className="flex min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2 hover:border-white/20">
                <span className="truncate text-sm text-white/60">{project.title}</span>
                <Button size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); updateProject(project.id, { archived: false, status: "active" }); openEntity({ type: "project", id: project.id }) }}>Восстановить</Button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
