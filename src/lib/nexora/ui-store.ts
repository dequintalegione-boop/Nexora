import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { Priority, Task, TaskStatus } from "./types"
import type { TaskFilterGroup } from "./task-filters"
import type { KanbanGroupBy } from "./kanban"
import type { TaskTemplate } from "./task-templates"

export type TaskTableColumn =
  | "title"
  | "status"
  | "priority"
  | "dueDate"
  | "scheduledDate"
  | "projects"
  | "tags"
  | "estimate"
  | "actual"
  | "updatedAt"

export const DEFAULT_TASK_TABLE_COLUMNS: TaskTableColumn[] = [
  "title", "status", "priority", "dueDate", "projects",
]

export const TASK_TABLE_COLUMN_LABELS: Record<TaskTableColumn, string> = {
  title: "Задача",
  status: "Статус",
  priority: "Приоритет",
  dueDate: "Срок",
  scheduledDate: "Запланировано",
  projects: "Проекты",
  tags: "Метки",
  estimate: "Оценка, мин",
  actual: "Факт, мин",
  updatedAt: "Изменено",
}

export type SavedTaskView = {
  id: string
  name: string
  filter: "all" | TaskStatus
  priorityFilter: "all" | Priority
  projectFilter: string
  sortBy: "priority" | "due" | "created" | "title"
  quickFilter: "all" | "today" | "inbox" | "overdue" | "week" | "unblocked"
  search: string
  layout: "list" | "table" | "kanban"
  columns?: TaskTableColumn[]
  advancedFilter?: TaskFilterGroup
  kanbanGroupBy?: KanbanGroupBy
}

export type TimelineNote = {
  id: string
  at: string
  title: string
  detail?: string
}

export type TaskOccurrenceContext = {
  seriesId: string
  occurrenceDate: string
  task: Task
}

export type PersistedUIState = {
  savedTaskViews: SavedTaskView[]
  taskTableColumns: TaskTableColumn[]
  kanbanGroupBy: KanbanGroupBy
  taskTemplates: TaskTemplate[]
  timelineNotes: TimelineNote[]
  sidebarCollapsed: boolean
}

export function getPersistedUIState(state: PersistedUIState): PersistedUIState {
  return {
    savedTaskViews: state.savedTaskViews,
    taskTableColumns: state.taskTableColumns,
    kanbanGroupBy: state.kanbanGroupBy,
    taskTemplates: state.taskTemplates,
    timelineNotes: state.timelineNotes,
    sidebarCollapsed: state.sidebarCollapsed,
  }
}

function readLegacySidebarState(): boolean {
  try {
    return localStorage.getItem("nexora-sidebar-collapsed") === "1"
  } catch {
    return false
  }
}

type UIState = PersistedUIState & {
  taskId: string | null
  taskOccurrence: TaskOccurrenceContext | null
  toggleSidebarCollapsed: () => void
  setTaskId: (id: string | null) => void
  setTaskOccurrence: (occurrence: TaskOccurrenceContext | null) => void
  saveTaskView: (view: Omit<SavedTaskView, "id">) => void
  removeTaskView: (id: string) => void
  toggleTaskTableColumn: (column: TaskTableColumn) => void
  setKanbanGroupBy: (groupBy: KanbanGroupBy) => void
  saveTaskTemplate: (template: Omit<TaskTemplate, "id">) => void
  updateTaskTemplate: (id: string, patch: Partial<Omit<TaskTemplate, "id">>) => void
  removeTaskTemplate: (id: string) => void
  replaceTaskTemplates: (templates: TaskTemplate[]) => void
  addTimelineNote: (note: Omit<TimelineNote, "id">) => void
  removeTimelineNote: (id: string) => void
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      taskId: null,
      taskOccurrence: null,
      savedTaskViews: [],
      taskTableColumns: DEFAULT_TASK_TABLE_COLUMNS,
      kanbanGroupBy: "status",
      taskTemplates: [],
      timelineNotes: [],
      sidebarCollapsed: readLegacySidebarState(),
      toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setTaskId: (taskId) => set({ taskId, ...(taskId === null ? { taskOccurrence: null } : {}) }),
      setTaskOccurrence: (taskOccurrence) => set({ taskOccurrence }),
      saveTaskView: (view) => set((state) => ({
        savedTaskViews: [
          ...state.savedTaskViews,
          { ...view, id: `view_${Date.now().toString(36)}` },
        ],
      })),
      removeTaskView: (id) => set((state) => ({
        savedTaskViews: state.savedTaskViews.filter((view) => view.id !== id),
      })),
      setKanbanGroupBy: (kanbanGroupBy) => set({ kanbanGroupBy }),
      saveTaskTemplate: (template) => set((state) => ({
        taskTemplates: [...state.taskTemplates, {
          ...template,
          id: `template_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          updatedAt: template.updatedAt ?? new Date().toISOString(),
        }],
      })),
      updateTaskTemplate: (id, patch) => set((state) => ({
        taskTemplates: state.taskTemplates.map((template) =>
          template.id === id
            ? { ...template, ...patch, id, updatedAt: new Date().toISOString() }
            : template
        ),
      })),
      removeTaskTemplate: (id) => set((state) => ({
        taskTemplates: state.taskTemplates.filter((template) => template.id !== id),
      })),
      replaceTaskTemplates: (taskTemplates) => set({ taskTemplates }),
      addTimelineNote: (note) => set((state) => ({
        timelineNotes: [
          ...state.timelineNotes,
          {
            ...note,
            id: `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          },
        ],
      })),
      removeTimelineNote: (id) => set((state) => ({
        timelineNotes: state.timelineNotes.filter((note) => note.id !== id),
      })),
      toggleTaskTableColumn: (column) => set((state) => {
        const current = state.taskTableColumns ?? DEFAULT_TASK_TABLE_COLUMNS
        if (current.includes(column)) {
          if (column === "title" || current.length === 1) return state
          return { taskTableColumns: current.filter((item) => item !== column) }
        }
        return { taskTableColumns: [...current, column] }
      }),
    }),
    {
      name: "nexora-ui-v1",
      partialize: (state: UIState) => getPersistedUIState(state),
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<UIState>),
        taskOccurrence: null,
        taskTableColumns: (persisted as Partial<UIState>).taskTableColumns ?? DEFAULT_TASK_TABLE_COLUMNS,
        kanbanGroupBy: (persisted as Partial<UIState>).kanbanGroupBy ?? "status",
        taskTemplates: (persisted as Partial<UIState>).taskTemplates ?? [],
        timelineNotes: (persisted as Partial<UIState>).timelineNotes ?? [],
      }),
    },
  ),
)
