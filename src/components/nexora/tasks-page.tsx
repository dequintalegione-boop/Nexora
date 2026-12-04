import { useMemo, useState, type ReactNode } from "react"
import { useNexora } from "@/lib/nexora/store"
import { DEFAULT_TASK_TABLE_COLUMNS, TASK_TABLE_COLUMN_LABELS, useUI, type TaskOccurrenceContext, type TaskTableColumn } from "@/lib/nexora/ui-store"
import {
  getTaskStatusLabels,
  getTaskPriorityLabels,
  getActiveTaskStatuses,
  getActiveTaskPriorities,
  getStatusSelectOptions,
  isOpenStatus,
} from "@/lib/nexora/copy"
import { addDays, dateTimeLocalDateKey, isoDate } from "@/lib/nexora/dates"
import { expandTasksForView, getTaskOccurrenceViewRange, type TaskViewItem } from "@/lib/nexora/task-view-occurrences"
import type { TaskStatus, Priority } from "@/lib/nexora/types"
import { Button, Card, Input, Select, Badge, Textarea } from "./ui"
import { getDependencyState, getTaskChildren } from "@/lib/nexora/task-logic"
import { createTaskFilterGroup, matchesTaskFilterGroup, type TaskFilterGroup } from "@/lib/nexora/task-filters"
import { TaskFilterBuilder } from "./task-filter-builder"
import { getKanbanColumns, getKanbanDropPatch, getKanbanTaskColumnIds, isKanbanWipExceeded } from "@/lib/nexora/kanban"
import {
  buildTaskInputFromTemplate,
  createTaskTemplateFromTask,
  exportTaskTemplatePack,
  filterTemplatesByCategory,
  listTemplateCategories,
  mergeImportedTemplates,
  parseTaskTemplatePack,
} from "@/lib/nexora/task-templates"
import type { KanbanGroupBy } from "@/lib/nexora/kanban"

export function TasksPage() {
  const tasks = useNexora((s) => s.tasks)
  const settings = useNexora((s) => s.settings)
  const statusLabels = getTaskStatusLabels(settings)
  const priorityLabels = getTaskPriorityLabels(settings)
  const activeStatuses = getActiveTaskStatuses(settings)
  const doneStatus = activeStatuses.find((status) => status.category === "done")?.id
  const activePriorities = getActiveTaskPriorities(settings)
  const projects = useNexora((s) => s.projects)
  const addTask = useNexora((s) => s.addTask)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const updateTask = useNexora((s) => s.updateTask)
  const archiveTask = useNexora((s) => s.archiveTask)
  const restoreTask = useNexora((s) => s.restoreTask)
  const removeTask = useNexora((s) => s.removeTask)
  const permanentlyDeleteTask = useNexora((s) => s.permanentlyDeleteTask)
  const setTaskId = useUI((s) => s.setTaskId)
  const setTaskOccurrence = useUI((s) => s.setTaskOccurrence)
  const materializeTaskOccurrence = useNexora((s) => s.materializeTaskOccurrence)
  const savedTaskViews = useUI((s) => s.savedTaskViews)
  const saveTaskView = useUI((s) => s.saveTaskView)
  const removeTaskView = useUI((s) => s.removeTaskView)
  const taskTableColumns = useUI((s) => s.taskTableColumns ?? DEFAULT_TASK_TABLE_COLUMNS)
  const toggleTaskTableColumn = useUI((s) => s.toggleTaskTableColumn)
  const kanbanGroupBy = useUI((s) => s.kanbanGroupBy)
  const setKanbanGroupBy = useUI((s) => s.setKanbanGroupBy)
  const taskTemplates = useUI((s) => s.taskTemplates)
  const saveTaskTemplate = useUI((s) => s.saveTaskTemplate)
  const replaceTaskTemplates = useUI((s) => s.replaceTaskTemplates)
  const removeTaskTemplate = useUI((s) => s.removeTaskTemplate)

  const [view, setView] = useState<"active" | "archive" | "trash">("active")
  const [newTaskTitle, setNewTaskTitle] = useState("")
  const [newTaskListText, setNewTaskListText] = useState("")
  const [layout, setLayout] = useState<"list" | "table" | "kanban">("list")
  const [quickFilter, setQuickFilter] = useState<"all" | "today" | "inbox" | "overdue" | "week" | "unblocked">("all")
  const [draggedTask, setDraggedTask] = useState<TaskViewItem | null>(null)
  const [showRecurringInstances, setShowRecurringInstances] = useState(true)
  const [filter, setFilter] = useState<"all" | TaskStatus>("all")
  const [priorityFilter, setPriorityFilter] = useState<"all" | Priority>("all")
  const [projectFilter, setProjectFilter] = useState("all")
  const [sortBy, setSortBy] = useState<"priority" | "due" | "created" | "title">("priority")
  const [search, setSearch] = useState("")
  const [viewName, setViewName] = useState("")
  const [templateName, setTemplateName] = useState("")
  const [templateId, setTemplateId] = useState("")
  const [templateCategory, setTemplateCategory] = useState("")
  const [templateDueOffset, setTemplateDueOffset] = useState("")
  const [templateScheduledOffset, setTemplateScheduledOffset] = useState("")
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState("all")
  const [templateImportMessage, setTemplateImportMessage] = useState("")
  const [bulkScheduledDate, setBulkScheduledDate] = useState("")
  const [bulkDueDate, setBulkDueDate] = useState("")
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [advancedFilter, setAdvancedFilter] = useState<TaskFilterGroup>(() => createTaskFilterGroup())

  const today = isoDate()
  const weekLimit = addDays(today, 7)
  const recurrenceRange = useMemo(
    () => getTaskOccurrenceViewRange(today, quickFilter),
    [today, quickFilter],
  )
  const taskViewItems = useMemo<TaskViewItem[]>(
    () => view === "active" && showRecurringInstances
      ? expandTasksForView(tasks, recurrenceRange)
      : tasks,
    [tasks, view, showRecurringInstances, recurrenceRange],
  )

  const filtered = useMemo(() => {
    return taskViewItems
      .filter((t) => {
        if (view === "active") return !t.archived && !t.deletedAt
        if (view === "archive") return Boolean(t.archived) && !t.deletedAt
        return Boolean(t.deletedAt)
      })
      .filter((t) => filter === "all" || t.status === filter)
      .filter((t) => priorityFilter === "all" || t.priority === priorityFilter)
      .filter((t) => projectFilter === "all" || t.projectId === projectFilter || (t.projectIds ?? []).includes(projectFilter))
      .filter((t) => !search || t.title.toLowerCase().includes(search.toLowerCase()))
      .filter((t) => {
        if (quickFilter === "today") return t.scheduledDate === today || t.dueDate === today || dateTimeLocalDateKey(t.startAt) === today
        if (quickFilter === "inbox") return t.status === "inbox"
        if (quickFilter === "overdue") return Boolean(t.dueDate && t.dueDate < today && t.status !== "done")
        if (quickFilter === "week") {
          const date = t.scheduledDate || t.dueDate || dateTimeLocalDateKey(t.startAt)
          return Boolean(date && date >= today && date <= weekLimit)
        }
        if (quickFilter === "unblocked") return !getDependencyState(t, tasks).isBlocked
        return true
      })
      .filter((t) => settings.showAdvancedTaskTools !== true || matchesTaskFilterGroup(t, advancedFilter, tasks))
      .sort((a, b) => {
        const prio = { critical: 0, high: 1, medium: 2, low: 3, none: 4 } as Record<string, number>
        if (sortBy === "due") return (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31")
        if (sortBy === "created") return b.createdAt.localeCompare(a.createdAt)
        if (sortBy === "title") return a.title.localeCompare(b.title, "ru")
        return (prio[a.priority] ?? 5) - (prio[b.priority] ?? 5)
      })
  }, [tasks, taskViewItems, filter, priorityFilter, projectFilter, search, view, quickFilter, today, weekLimit, sortBy, advancedFilter, settings.showAdvancedTaskTools])

  const createTaskFromView = () => {
    const title = newTaskTitle.trim()
    if (!title) return
    const id = addTask({ title, status: "inbox", priority: "none" })
    setNewTaskTitle("")
    setTaskOccurrence(null)
    setTaskId(id)
  }

  const createTasksFromList = () => {
    const titles = newTaskListText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (titles.length === 0) return
    titles.forEach((title) => addTask({ title, status: "inbox", priority: "none" }))
    setNewTaskListText("")
  }

  const isRecurrenceInstance = (task: TaskViewItem) => Boolean(task.recurrenceParentId && task.recurrenceParentId !== task.id && task.occurrenceDate)
  const isRecurrenceSeries = (task: TaskViewItem) => Boolean((task.recurrenceRule || task.repeat) && (!task.recurrenceParentId || task.recurrenceParentId === task.id))
  const getProjectNames = (task: TaskViewItem) => {
    const ids = task.projectIds?.length ? task.projectIds : task.projectId ? [task.projectId] : []
    return ids.map((id) => projects.find((project) => project.id === id)?.title).filter((name): name is string => Boolean(name))
  }
  const isDeadlineUrgent = (task: TaskViewItem) => {
    if (!task.dueDate || task.completedAt) return false
    // Дата срока хранится без времени: дедлайн считается концом указанного дня.
    const deadline = new Date(task.dueDate + "T23:59:59").getTime()
    return Number.isFinite(deadline) && deadline - Date.now() < 24 * 60 * 60 * 1000
  }
  const formatDate = (value: string) => {
    const date = new Date(value.slice(0, 10) + "T00:00:00")
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ru-RU")
  }

  const openTask = (task: TaskViewItem) => {
    if (task.virtualOccurrence && task.recurrenceParentId && task.occurrenceDate) {
      const occurrence: TaskOccurrenceContext = {
        seriesId: task.recurrenceSeriesId ?? task.recurrenceParentId,
        occurrenceDate: task.occurrenceDate,
        task,
      }
      setTaskId(occurrence.seriesId)
      setTaskOccurrence(occurrence)
      return
    }
    setTaskOccurrence(null)
    setTaskId(task.id)
  }

  const kanbanColumns = getKanbanColumns(kanbanGroupBy, projects, statusLabels, priorityLabels)
  const selectedCount = selectedTaskIds.filter((id) => filtered.some((task) => !task.virtualOccurrence && task.id === id)).length
  const toggleTaskSelection = (id: string) => {
    setSelectedTaskIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  }
  const clearSelection = () => setSelectedTaskIds([])
  const applySavedView = (id: string) => {
    const saved = savedTaskViews.find((item) => item.id === id)
    if (!saved) return
    setFilter(saved.filter)
    setPriorityFilter(saved.priorityFilter)
    setProjectFilter(saved.projectFilter)
    setSortBy(saved.sortBy)
    setQuickFilter(saved.quickFilter)
    setSearch(saved.search)
    setAdvancedFilter(saved.advancedFilter ?? createTaskFilterGroup())
    setKanbanGroupBy(saved.kanbanGroupBy ?? "status")
    setLayout(saved.layout)
    if (saved.columns?.length) useUI.setState({ taskTableColumns: saved.columns })
    setView("active")
    clearSelection()
  }
  const handleSaveView = () => {
    const name = viewName.trim()
    if (!name) return
    saveTaskView({ name, filter, priorityFilter, projectFilter, sortBy, quickFilter, search, layout, columns: taskTableColumns, advancedFilter, kanbanGroupBy })
    setViewName("")
  }
  const selectedTasks = filtered.filter((task) => !task.virtualOccurrence && selectedTaskIds.includes(task.id))
  const bulkSetStatus = (status: TaskStatus) => { selectedTasks.forEach((task) => setTaskStatus(task.id, status)); clearSelection() }
  const bulkSetPriority = (priority: Priority) => { selectedTasks.forEach((task) => updateTask(task.id, { priority })); clearSelection() }
  const bulkArchive = () => { selectedTasks.forEach((task) => archiveTask(task.id)); clearSelection() }
  const bulkTrash = () => { if (!window.confirm(`Переместить в корзину ${selectedTasks.length} задач?`)) return; selectedTasks.forEach((task) => removeTask(task.id)); clearSelection() }
  const bulkSetScheduledDate = (date: string) => { selectedTasks.forEach((task) => updateTask(task.id, { scheduledDate: date || undefined })) }
  const bulkSetDueDate = (date: string) => { selectedTasks.forEach((task) => updateTask(task.id, { dueDate: date || undefined })) }
  const bulkSetProject = (projectId: string) => {
    selectedTasks.forEach((task) => updateTask(task.id, { projectId: projectId || undefined, projectIds: projectId ? [projectId] : [] }))
    clearSelection()
  }
  const templateCategories = useMemo(() => listTemplateCategories(taskTemplates), [taskTemplates])
  const visibleTemplates = useMemo(
    () => filterTemplatesByCategory(taskTemplates, templateCategoryFilter),
    [taskTemplates, templateCategoryFilter],
  )

  const handleSaveTemplate = () => {
    const task = selectedTasks[0]
    const name = templateName.trim()
    if (!task || !name) return
    const dueOffsetDays = templateDueOffset.trim() === "" ? undefined : Number(templateDueOffset)
    const scheduledOffsetDays = templateScheduledOffset.trim() === "" ? undefined : Number(templateScheduledOffset)
    saveTaskTemplate(
      createTaskTemplateFromTask(task, name, {
        category: templateCategory.trim() || undefined,
        dueOffsetDays: Number.isFinite(dueOffsetDays) ? dueOffsetDays : undefined,
        scheduledOffsetDays: Number.isFinite(scheduledOffsetDays) ? scheduledOffsetDays : undefined,
      }),
    )
    setTemplateName("")
    setTemplateCategory("")
    setTemplateDueOffset("")
    setTemplateScheduledOffset("")
  }
  const createFromTemplate = () => {
    const template = taskTemplates.find((item) => item.id === templateId)
    if (!template) return
    const templateInput = buildTaskInputFromTemplate(template)
    const activeProjectIds = new Set(projects.filter((project) => !project.archived).map((project) => project.id))
    templateInput.projectIds = (templateInput.projectIds ?? []).filter((id) => activeProjectIds.has(id))
    if (templateInput.projectId && !activeProjectIds.has(templateInput.projectId)) templateInput.projectId = templateInput.projectIds[0]
    if (!templateInput.projectId && templateInput.projectIds.length > 0) templateInput.projectId = templateInput.projectIds[0]
    const id = addTask(templateInput)
    setTaskOccurrence(null)
    setTaskId(id)
    setTemplateId("")
  }

  const exportTemplates = () => {
    const pack = exportTaskTemplatePack(taskTemplates)
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `nexora-task-templates-${new Date().toISOString().slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setTemplateImportMessage(`Экспортировано шаблонов: ${taskTemplates.length}`)
  }

  const importTemplatesFromFile = async (file: File | null) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseTaskTemplatePack(JSON.parse(text))
      if (!parsed.ok) {
        setTemplateImportMessage(parsed.errors.join(" · ") || "Импорт не удался")
        return
      }
      const merged = mergeImportedTemplates(taskTemplates, parsed.imported, "rename")
      replaceTaskTemplates(merged)
      const msg = [`Импортировано: ${parsed.imported.length}`]
      if (parsed.warnings.length) msg.push(`предупреждений: ${parsed.warnings.length}`)
      setTemplateImportMessage(msg.join(" · "))
    } catch (error) {
      setTemplateImportMessage(error instanceof Error ? error.message : "Не удалось прочитать файл")
    }
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Задачи</h1>
        <p className="text-xs text-muted">{view === "active" ? "Активные задачи" : view === "archive" ? "Архив задач" : "Корзина"}</p>
      </div>

      {settings.showAdvancedTaskTools === true && view === "active" && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">Шаблоны</span>
            <Select value={templateCategoryFilter} onChange={(e) => setTemplateCategoryFilter(e.target.value)} className="min-w-36">
              <option value="all">Все категории</option>
              <option value="__none__">Без категории</option>
              {templateCategories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </Select>
            <Select value={templateId} onChange={(event) => setTemplateId(event.target.value)} className="min-w-48">
              <option value="">Выбрать шаблон…</option>
              {visibleTemplates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.category ? `[${template.category}] ` : ""}{template.name}
                  {template.recurrenceRule ? " · серия" : ""}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={createFromTemplate} disabled={!templateId}>Создать задачу</Button>
            <Button size="sm" variant="secondary" onClick={exportTemplates} disabled={taskTemplates.length === 0}>Экспорт JSON</Button>
            <label className="inline-flex cursor-pointer items-center">
              <span className="sr-only">Импорт шаблонов</span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => {
                  void importTemplatesFromFile(event.target.files?.[0] ?? null)
                  event.target.value = ""
                }}
              />
              <span className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/70 hover:bg-white/[0.06]">Импорт JSON</span>
            </label>
          </div>
          {visibleTemplates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {visibleTemplates.map((template) => (
                <Button
                  key={template.id}
                  size="sm"
                  variant="ghost"
                  title={`Удалить шаблон ${template.name}`}
                  onClick={() => { if (window.confirm("Удалить этот шаблон задачи?")) removeTaskTemplate(template.id) }}
                >
                  × {template.name}
                </Button>
              ))}
            </div>
          )}
          {templateImportMessage && <p className="text-xs text-muted">{templateImportMessage}</p>}
        </div>
      )}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 p-1">
            <Button size="sm" variant={view === "active" ? "primary" : "ghost"} onClick={() => setView("active")}>Активные</Button>
            <Button size="sm" variant={view === "archive" ? "primary" : "ghost"} onClick={() => setView("archive")}>Архив</Button>
            <Button size="sm" variant={view === "trash" ? "primary" : "ghost"} onClick={() => setView("trash")}>Корзина</Button>
          </div>
          {view === "active" && (
            <Select aria-label="Представление задач" value={layout} onChange={(event) => setLayout(event.target.value as typeof layout)} className="w-36">
              <option value="list">Список</option>
              <option value="table">Таблица</option>
              <option value="kanban">Канбан</option>
            </Select>
          )}
        </div>
        {view === "active" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1">
              {([["all", "Все"], ["today", "Сегодня"], ["inbox", "Входящие"], ["overdue", "Просрочено"], ["week", "На неделе"], ["unblocked", "Не заблокированы"]] as const).map(([key, label]) => (
                <Button key={key} size="sm" variant={quickFilter === key ? "secondary" : "ghost"} onClick={() => setQuickFilter(key)}>{label}</Button>
              ))}
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-muted" title={`Виртуальные повторения вычисляются для ${recurrenceRange.start} — ${recurrenceRange.end}`}>
              <input type="checkbox" checked={showRecurringInstances} onChange={(event) => setShowRecurringInstances(event.target.checked)} />
              Повторы
            </label>
          </div>
        )}
        <Select value={filter} onChange={(e) => setFilter(e.target.value as any)}>
          <option value="all">Все статусы</option>
          {activeStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
        <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as any)}>
          <option value="all">Все приоритеты</option>
          {activePriorities.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
          <option value="all">Все проекты</option>
          {projects.filter((project) => !project.archived).map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
        </Select>
        <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
          <option value="priority">По приоритету</option>
          <option value="due">По сроку</option>
          <option value="created">Сначала новые</option>
          <option value="title">По названию</option>
        </Select>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск..." className="max-w-xs" />
      </div>

      {settings.showAdvancedTaskTools === true && view === "active" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <span className="text-xs text-muted">Сохранённые представления</span>
          <Select value="" onChange={(event) => applySavedView(event.target.value)} className="min-w-44">
            <option value="">Открыть представление...</option>
            {savedTaskViews.map((saved) => <option key={saved.id} value={saved.id}>{saved.name}</option>)}
          </Select>
          <Input value={viewName} onChange={(event) => setViewName(event.target.value)} placeholder="Название представления" className="max-w-52" />
          <Button size="sm" variant="secondary" onClick={handleSaveView} disabled={!viewName.trim()}>Сохранить текущие фильтры</Button>
          {savedTaskViews.map((saved) => (
            <Button key={saved.id} size="sm" variant="ghost" title={`Удалить представление «${saved.name}»`} onClick={() => { if (window.confirm(`Удалить сохранённое представление «${saved.name}»?`)) removeTaskView(saved.id) }}>× {saved.name}</Button>
          ))}
        </div>
      )}

      {settings.showAdvancedTaskTools === true && view === "active" && (
        <TaskFilterBuilder
          group={advancedFilter}
          onChange={setAdvancedFilter}
          projects={projects.filter((project) => !project.archived)}
          statusLabels={Object.fromEntries(activeStatuses.map((s) => [s.id, s.label])) as typeof statusLabels}
          priorityLabels={Object.fromEntries(activePriorities.map((p) => [p.id, p.label])) as typeof priorityLabels}
        />
      )}

      {view === "active" && selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-400/20 bg-teal-400/5 p-3">
          <strong className="text-sm">Выбрано: {selectedCount}</strong>
          <Select value="" onChange={(event) => event.target.value && bulkSetStatus(event.target.value as TaskStatus)}>
            <option value="">Изменить статус...</option>
            {activeStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
          <Select value="" onChange={(event) => event.target.value && bulkSetPriority(event.target.value as Priority)}>
            <option value="">Изменить приоритет...</option>
            {activePriorities.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
          <Button size="sm" variant="secondary" onClick={bulkArchive}>В архив</Button>
          <Button size="sm" variant="ghost" onClick={bulkTrash}>В корзину</Button>
          <Select value="" onChange={(event) => event.target.value && bulkSetProject(event.target.value)}>
            <option value="">Назначить проект...</option>
            {projects.filter((project) => !project.archived).map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
          </Select>
          <label className="flex items-center gap-1 text-xs text-muted">План <input type="date" className="field w-36" value={bulkScheduledDate} onChange={(event) => setBulkScheduledDate(event.target.value)} /></label>
          <Button size="sm" variant="secondary" onClick={() => bulkSetScheduledDate(bulkScheduledDate)}>Применить план</Button>
          <Button size="sm" variant="ghost" onClick={() => bulkSetScheduledDate("")}>Очистить план</Button>
          <label className="flex items-center gap-1 text-xs text-muted">Срок <input type="date" className="field w-36" value={bulkDueDate} onChange={(event) => setBulkDueDate(event.target.value)} /></label>
          <Button size="sm" variant="secondary" onClick={() => bulkSetDueDate(bulkDueDate)}>Применить срок</Button>
          <Button size="sm" variant="ghost" onClick={() => bulkSetDueDate("")}>Очистить срок</Button>
          {settings.showAdvancedTaskTools === true && selectedTasks.length === 1 && (
            <>
              <Input value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="Имя шаблона" className="max-w-40" />
              <Input value={templateCategory} onChange={(e) => setTemplateCategory(e.target.value)} placeholder="Категория" className="max-w-32" list="nexora-template-categories" />
              <datalist id="nexora-template-categories">
                {templateCategories.map((category) => <option key={category} value={category} />)}
              </datalist>
              <Input type="number" value={templateDueOffset} onChange={(e) => setTemplateDueOffset(e.target.value)} placeholder="Срок +дн" className="w-24" title="Смещение срока в днях от даты создания" />
              <Input type="number" value={templateScheduledOffset} onChange={(e) => setTemplateScheduledOffset(e.target.value)} placeholder="План +дн" className="w-24" title="Смещение плана в днях от даты создания" />
              <Button size="sm" variant="secondary" onClick={handleSaveTemplate} disabled={!templateName.trim()}>Сохранить шаблон</Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={clearSelection}>Снять выделение</Button>
        </div>
      )}

      {view === "active" && layout === "list" && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="task-list-bulk-input" className="text-sm font-medium">Быстрое добавление задач</label>
            <span className="text-xs text-muted">Каждая строка — отдельная задача</span>
          </div>
          <Textarea
            id="task-list-bulk-input"
            value={newTaskListText}
            onChange={(event) => setNewTaskListText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                createTasksFromList()
              }
            }}
            placeholder={"Например:\nПозвонить клиенту\nПодготовить отчёт\nКупить продукты"}
            rows={3}
            className="min-h-24"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">Пустые строки будут пропущены · Ctrl/Cmd+Enter для добавления</span>
            <Button size="sm" onClick={createTasksFromList} disabled={!newTaskListText.split(/\r?\n/).some((line) => line.trim())}>
              Добавить задачи
            </Button>
          </div>
        </div>
      )}

      {view === "active" && (layout === "table" || layout === "kanban") && (
        <div className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-2">
          <Input value={newTaskTitle} onChange={(event) => setNewTaskTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") createTaskFromView() }} placeholder="Название новой задачи…" className="min-w-0 flex-1" />
          <Button size="sm" onClick={createTaskFromView} disabled={!newTaskTitle.trim()}>Добавить задачу</Button>
        </div>
      )}

      {view === "active" && layout === "table" && (
        <div className="flex flex-wrap gap-2 text-xs text-muted">
          {DEFAULT_TASK_TABLE_COLUMNS.map((col) => (
            <label key={col} className="flex items-center gap-1">
              <input type="checkbox" checked={taskTableColumns.includes(col)} onChange={() => toggleTaskTableColumn(col)} />
              {TASK_TABLE_COLUMN_LABELS[col]}
            </label>
          ))}
        </div>
      )}

      {view === "active" && layout === "kanban" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Группировка</span>
          <Select value={kanbanGroupBy} onChange={(e) => setKanbanGroupBy(e.target.value as KanbanGroupBy)}>
            <option value="status">Статусу</option>
            <option value="priority">Приоритету</option>
            <option value="project">Проекту</option>
          </Select>
        </div>
      )}

      {view === "active" && layout === "kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {kanbanColumns.map((column) => {
            const columnTasks = filtered.filter((task) => getKanbanTaskColumnIds(task, kanbanGroupBy).includes(column.id))
            const wipLimit = settings.kanbanWipLimits?.[column.id]
            const wipOver = isKanbanWipExceeded(columnTasks.length, wipLimit)
            return (
              <div
                key={column.id}
                className={"w-72 shrink-0 rounded-xl border p-3 " + (wipOver ? "border-amber-500/50 bg-amber-500/5" : "border-white/10 bg-white/[0.02]")}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!draggedTask) return
                  if (getKanbanTaskColumnIds(draggedTask, kanbanGroupBy).includes(column.id)) {
                    setDraggedTask(null)
                    return
                  }
                  const patch = getKanbanDropPatch(kanbanGroupBy, column.id)
                  if (!patch) {
                    setDraggedTask(null)
                    return
                  }
                  const targetTaskId = draggedTask.virtualOccurrence
                    ? materializeTaskOccurrence(draggedTask)
                    : draggedTask.id
                  if (targetTaskId) {
                    if (patch.status) setTaskStatus(targetTaskId, patch.status as TaskStatus)
                    else if (Object.keys(patch).length) updateTask(targetTaskId, patch)
                  }
                  setDraggedTask(null)
                }}
              >
                <div className="mb-2 flex items-center justify-between">
                  <strong className="text-sm">{column.label}</strong>
                  <span className={"text-xs " + (wipOver ? "font-medium text-amber-300" : "text-muted")}>
                    {wipLimit ? `${columnTasks.length}/${wipLimit}` : columnTasks.length}
                    {wipOver ? " ⚠" : ""}
                  </span>
                </div>
                <div className="space-y-2">
                  {columnTasks.map((task) => (
                    <Card
                      key={task.id}
                      className="cursor-pointer p-3"
                      draggable
                      onDragStart={() => setDraggedTask(task)}
                      onDragEnd={() => setDraggedTask(null)}
                      onClick={() => openTask(task)}
                    >
                      <div className="font-medium">{task.title}</div>
                      {isRecurrenceSeries(task) && <span className="mt-1 block text-[10px] text-sky-300">Серия повторений</span>}
                      {isRecurrenceInstance(task) && <span className="mt-1 block text-[10px] text-teal-300">Повтор · {task.occurrenceDate}</span>}
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge priority={task.priority}>{priorityLabels[task.priority]}</Badge>
                        {task.dueDate && <span className="text-xs text-muted">до {task.dueDate}</span>}
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : view === "active" && layout === "table" ? (
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.03] text-left text-xs text-muted">
              <tr>
                <th className="p-2"> </th>
                {taskTableColumns.map((col) => <th key={col} className="p-2">{TASK_TABLE_COLUMN_LABELS[col]}</th>)}
              </tr>
            </thead>
            <tbody>
              {filtered.map((task) => (
                <tr key={task.id} className="border-t border-white/5 hover:bg-white/[0.02]" onClick={() => openTask(task)}>
                  <td className="p-2" onClick={(e) => e.stopPropagation()}>
                    {isRecurrenceInstance(task)
                      ? <span className="text-xs text-teal-300" title={task.virtualOccurrence ? "Виртуальный экземпляр повторения" : "Сохранённый экземпляр повторения"}>↻</span>
                      : <input type="checkbox" checked={selectedTaskIds.includes(task.id)} onChange={() => toggleTaskSelection(task.id)} />}
                  </td>
                  {taskTableColumns.map((col) => {
                    const cell: Record<TaskTableColumn, ReactNode> = {
                      title: (
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {task.title}
                          {isRecurrenceSeries(task) && <span className="text-[10px] text-sky-300">Серия</span>}
                          {isRecurrenceInstance(task) && <span className="text-[10px] text-teal-300">Повтор · {task.occurrenceDate}</span>}
                        </span>
                      ),
                      status: task.virtualOccurrence ? (statusLabels[task.status] ?? task.status) : (
                        <Select className="w-36" value={task.status} onClick={(e) => e.stopPropagation()} onChange={(event) => setTaskStatus(task.id, event.target.value as TaskStatus)}>
                          {getStatusSelectOptions(settings, task.status).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </Select>
                      ),
                      priority: <Badge priority={task.priority}>{priorityLabels[task.priority]}</Badge>,
                      dueDate: task.dueDate ? <span className={isDeadlineUrgent(task) ? "font-semibold text-red-400" : ""}>{formatDate(task.dueDate)}</span> : "—",
                      scheduledDate: task.scheduledDate ? formatDate(task.scheduledDate) : "—",
                      projects: (task.projectIds?.length ? task.projectIds : task.projectId ? [task.projectId] : [])
                        .map((id) => projects.find((project) => project.id === id)?.title)
                        .filter((name): name is string => Boolean(name))
                        .join(", ") || "—",
                      tags: task.tags?.join(", ") || "—",
                      estimate: task.estimatedMinutes != null ? `${task.estimatedMinutes}м` : "—",
                      actual: task.actualMinutes != null ? `${task.actualMinutes}м` : "—",
                      updatedAt: new Date(task.updatedAt).toLocaleString(),
                    }
                    return <td key={col} className="p-2">{cell[col]}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((task) => (
            <Card key={task.id} className="flex cursor-pointer flex-wrap items-center gap-3 p-3" onClick={() => openTask(task)}>
              {view === "active" && !task.virtualOccurrence && (
                <input type="checkbox" checked={selectedTaskIds.includes(task.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleTaskSelection(task.id)} />
              )}
              {task.virtualOccurrence
                ? <span className="w-36 shrink-0 text-xs text-muted">{statusLabels[task.status] ?? task.status}</span>
                : <Select value={task.status} onClick={(e) => e.stopPropagation()} onChange={(e) => setTaskStatus(task.id, e.target.value as TaskStatus)} className="w-36">
                {getStatusSelectOptions(settings, task.status).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{task.title}</div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-[11px] leading-4 text-muted">
                  {getProjectNames(task).length > 0 && (
                    <span className="max-w-56 truncate">Проект: {getProjectNames(task).join(", ")}</span>
                  )}
                  {task.completedAt ? (
                    <span>Выполнено: {formatDate(task.completedAt)}</span>
                  ) : task.dueDate ? (
                    <span className={isDeadlineUrgent(task) ? "font-semibold text-red-400" : ""}>
                      Срок: {formatDate(task.dueDate)}
                    </span>
                  ) : task.scheduledDate ? (
                    <span>Дата выполнения: {formatDate(task.scheduledDate)}</span>
                  ) : null}
                  {!task.completedAt && task.dueDate && task.scheduledDate && (
                    <span>Запланировано: {formatDate(task.scheduledDate)}</span>
                  )}
                </div>
                {isRecurrenceSeries(task) && <div className="text-[10px] text-sky-300">Серия повторений</div>}
                {isRecurrenceInstance(task) && <div className="text-[10px] text-teal-300">Повтор · {task.occurrenceDate}</div>}
              </div>
              <div className="flex items-center gap-2">
                {getDependencyState(task, tasks).isBlocked && <Badge priority="high">Заблокирована</Badge>}
                {getTaskChildren(tasks, task.id).length > 0 && <span className="text-xs text-muted">↳ {getTaskChildren(tasks, task.id).length}</span>}
                <Badge priority={task.priority}>{priorityLabels[task.priority]}</Badge>
              </div>
              {view === "active" && doneStatus && isOpenStatus(task.status, settings) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation()
                    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
                    if (taskId) setTaskStatus(taskId, doneStatus)
                  }}
                >
                  Отметить выполненной
                </Button>
              )}
              {view === "active" && !task.virtualOccurrence && <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); archiveTask(task.id) }}>Архив</Button>}
              {view !== "active" && <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); restoreTask(task.id) }}>Восстановить</Button>}
              {view === "active" && !task.virtualOccurrence && <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Переместить задачу «${task.title}» в корзину?`)) removeTask(task.id) }}>В корзину</Button>}
              {view === "trash" && <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); if (window.confirm("Удалить задачу навсегда? Это действие нельзя отменить.")) permanentlyDeleteTask(task.id) }}>Удалить навсегда</Button>}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
