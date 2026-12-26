import { create } from "zustand"
import { dateTimeLocalDateKey } from "./dates"
import { persist } from "zustand/middleware"
import { STATUS_LABEL, WIDGETS, isDoneStatus } from "./copy"
import { buildSeed, buildDemoSeed } from "./seed"
import { DEFAULT_POMODORO_SETTINGS, getNextPomodoroPhase, getPomodoroPhaseDurationMs, normalizePomodoroSettings } from "./pomodoro"
import { correctTimeSession } from "./time-tracking"
import { createTaskDomainEvent, replayPendingTaskEvents, taskEventBus } from "./task-events"
import type { CreateTaskDomainEventInput } from "./task-events"
import { createTaskRepository } from "./task-repository"
import { createTaskService } from "./task-service"
import { getTasksDueForAutomation, getTasksDueSoonForAutomation } from "./automations"
import { TaskAutomationEventAdapter } from "./automation-event-adapter"
import { createReminderTriggeredEventInput, type ReminderTriggeredInput } from "./reminder-events"
import { getTaskReminderTimestamp } from "./reminders"
import { CURRENT_SCHEMA_VERSION, migratePersistedData } from "./migrate"
import { appendProjectHistory, canSetProjectParent } from "./projects-logic"
import { appendGoalHistory } from "./goals-logic"
import type { TaskAutomationRule } from "./automations"
import type { TaskCsvApplyResult, TaskCsvConflictMode } from "./task-csv"
import { buildMaterializedTaskOccurrence, buildNextTaskOccurrence, deleteCalendarRecurrenceTasks, skipRecurrenceOccurrenceTask, updateRecurrenceSeriesTasks } from "./task-logic"
import type {
  DailyEntry,
  Direction,
  Goal,
  Habit,
  FinanceTransaction,
  Persisted,
  Project,
  SessionKind,
  Settings,
  Task,
  TaskStatus,
  RecurrenceRule,
  TimeSession,
  PomodoroPhase,
  ReadingItem,
} from "./types"

function nid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`
}

function nowISO(): string {
  return new Date().toISOString()
}

function localDateISO(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

export function defaultSettings(): Settings {
  const order = WIDGETS.map((w) => w.id)
  return {
    initialized: false,
    theme: "dark",
    showAdvancedTaskTools: false,
    accent: "#3ddc97",
    displayName: "",
    weekStartsOn: 1,
    widgetOrder: order,
    hiddenWidgets: [],
    notificationsEnabled: false,
    pomodoro: { ...DEFAULT_POMODORO_SETTINGS },
    calendarSnapMinutes: 15,
    calendarPixelsPerHour: 88,
    calendarFitToWindow: false,
    calendarStartHour: 6,
    calendarEndHour: 22,
    calendarView: "week",
    calendarDayCount: 3,
    calendarShowDue: true,
    calendarShowScheduled: true,
    calendarShowWeekends: true,
    calendarShowTimeEntries: true,
    calendarFilterProjectId: "",
    calendarFilterDirectionId: "",
    calendarFilterStatusId: "",
    calendarFilterTag: "",
    calendarFilterPriorityId: "",
    dashboardLayouts: [
      {
        id: "layout_default",
        name: "Стандарт",
        widgetOrder: [...order],
        hiddenWidgets: [],
        updatedAt: new Date().toISOString(),
      },
    ],
    activeLayoutId: "layout_default",
  }
}

function emptyData(): Persisted {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    directions: [],
    projects: [],
    tasks: [],
    habits: [],
    habitLogs: [],
    entries: [],
    goals: [],
    literature: [],
    transactions: [],
    sessions: [],
    activeTimer: null,
    settings: defaultSettings(),
    automationRules: [],
    automationRuns: [],
  }
}

type Store = Persisted & {
  transactions: FinanceTransaction[]
  hydrated: boolean
  markHydrated: () => void
  timerIntent: string | null
  loadSeed: (keepPrefs?: boolean) => void
  loadDemoData: () => void
  replaceAll: (data: Persisted) => void
  updateSettings: (patch: Partial<Settings>) => void
  moveWidget: (id: string, dir: -1 | 1) => void
  toggleWidget: (id: string) => void
  setWidgetSpan: (id: string, span: string | undefined) => void
  applyDashboardLayout: (layoutId: string) => void
  saveDashboardLayout: (name: string, layoutId?: string) => void
  renameDashboardLayout: (layoutId: string, name: string) => void
  deleteDashboardLayout: (layoutId: string) => void
  resetDashboardLayout: () => void
  addTask: (input: Partial<Task> & { title: string }) => string
  importTasks: (tasks: Task[], conflictMode?: TaskCsvConflictMode) => TaskCsvApplyResult
  updateTask: (id: string, patch: Partial<Task>) => void
  materializeTaskOccurrence: (occurrence: Task) => string | null
  deleteCalendarRecurrence: (seriesId: string, occurrenceDate: string, scope: "single" | "future") => boolean
  skipVirtualTaskOccurrence: (seriesId: string, occurrenceDate: string) => boolean
  setTaskStatus: (id: string, status: TaskStatus) => void
  skipTaskOccurrence: (id: string) => boolean
  updateRecurrenceSeries: (id: string, rule?: RecurrenceRule) => number
  archiveTask: (id: string) => void
  restoreTask: (id: string) => void
  removeTask: (id: string) => void
  permanentlyDeleteTask: (id: string) => void
  setTaskParent: (id: string, parentId?: string) => boolean
  addTaskDependency: (id: string, dependencyId: string) => boolean
  removeTaskDependency: (id: string, dependencyId: string) => void
  addFinanceTransaction: (input: Omit<FinanceTransaction, "id" | "createdAt" | "updatedAt">) => string
  updateFinanceTransaction: (id: string, patch: Partial<Omit<FinanceTransaction, "id" | "createdAt">>) => void
  removeFinanceTransaction: (id: string) => void
  addProject: (input: Partial<Project> & { title: string }) => string
  updateProject: (id: string, patch: Partial<Project>) => void
  addDirection: (input: Partial<Direction> & { title: string }) => string
  updateDirection: (id: string, patch: Partial<Direction>) => void
  addHabit: (input: Partial<Habit> & { title: string }) => string
  updateHabit: (id: string, patch: Partial<Habit>) => void
  setHabitValue: (habitId: string, date: string, value: number | boolean) => void
  skipHabit: (habitId: string, date: string, reason?: string) => void
  clearHabitLog: (habitId: string, date: string) => void
  upsertEntry: (date: string, patch: Partial<DailyEntry>) => void
  clearAutomationRuns: () => void
  addGoal: (input: Partial<Goal> & { title: string }) => string
  updateGoal: (id: string, patch: Partial<Goal>) => void
  addLiterature: (input: Partial<ReadingItem> & { title: string }) => string
  updateLiterature: (id: string, patch: Partial<ReadingItem>) => void
  removeLiterature: (id: string) => void
  startTimer: (input?: { taskId?: string; projectId?: string; title?: string; kind?: SessionKind }) => void
  startPomodoro: (input?: { taskId?: string; projectId?: string; title?: string }) => void
  advancePomodoro: (force?: boolean) => void
  pauseTimer: () => void
  resumeTimer: () => void
  stopTimer: () => string | null
  updateTimeSession: (id: string, patch: { startedAt?: string; endedAt?: string; title?: string }) => boolean
  markReminderTriggered: (input: ReminderTriggeredInput) => boolean
  setTimerIntent: (taskId: string | null) => void
  addAutomationRule: (rule: Omit<TaskAutomationRule, "id" | "createdAt" | "updatedAt">) => string
  updateAutomationRule: (id: string, patch: Partial<TaskAutomationRule>) => void
  removeAutomationRule: (id: string) => void
  runDueAutomations: () => void
}

function createStoreTaskService(
  getTasks: () => Task[],
  setTasks: (tasks: Task[]) => void,
  isDone: (status: TaskStatus) => boolean,
) {
  const repository = createTaskRepository(getTasks, setTasks)
  return createTaskService(repository, taskEventBus, {
    now: nowISO,
    createId: (prefix) => nid(prefix),
    isDoneStatus: isDone,
  })
}

function publishStoreTaskEvent(
  input: Omit<CreateTaskDomainEventInput, "eventId"> & { eventId?: string },
): void {
  taskEventBus.publish(createTaskDomainEvent({
    ...input,
    eventId: input.eventId ?? nid("event"),
    occurredAt: input.occurredAt ?? nowISO(),
  }))
}

const PROFILE_STORAGE_KEY = "nexora-v1"

export const useNexora = create<Store>()(
  persist(
    (set, get) => ({
      ...emptyData(),
      transactions: [],
      hydrated: false,
      markHydrated: () => set({ hydrated: true }),
      timerIntent: null,

      loadSeed: (keepPrefs = false) => {
        const current = get()
        const hasUserData = [
          current.directions,
          current.projects,
          current.tasks,
          current.habits,
          current.habitLogs,
          current.entries,
          current.goals,
          current.literature,
          current.transactions ?? [],
          current.sessions,
          current.automationRules ?? [],
          current.automationRuns ?? [],
        ].some((items) => items.length > 0)
        if (hasUserData) return
        const seed = buildSeed()
        set((state) => ({
          ...seed,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          settings: keepPrefs
            ? { ...seed.settings, ...state.settings, initialized: true }
            : { ...seed.settings, initialized: true },
          hydrated: true,
        }))
      },

      loadDemoData: () => {
        const demo = buildDemoSeed()
        set({
          ...demo,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          transactions: demo.transactions ?? [],
          automationRules: demo.automationRules ?? [],
          automationRuns: demo.automationRuns ?? [],
          hydrated: true,
          timerIntent: null,
        })
      },

      replaceAll: (data) => {
        const migrated = migratePersistedData(data)
        set({ ...migrated.data, transactions: migrated.data.transactions ?? [], automationRules: migrated.data.automationRules ?? [], automationRuns: migrated.data.automationRuns ?? [], hydrated: true, timerIntent: null })
      },

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      moveWidget: (id, dir) =>
        set((s) => {
          const order = [...s.settings.widgetOrder]
          const idx = order.indexOf(id)
          if (idx < 0) return s
          const next = idx + dir
          if (next < 0 || next >= order.length) return s
          ;[order[idx], order[next]] = [order[next], order[idx]]
          // Editing the live arrangement detaches from a named preset unless user saves.
          return { settings: { ...s.settings, widgetOrder: order, activeLayoutId: undefined } }
        }),

      toggleWidget: (id) =>
        set((s) => {
          const hidden = new Set(s.settings.hiddenWidgets)
          if (hidden.has(id)) hidden.delete(id)
          else hidden.add(id)
          return { settings: { ...s.settings, hiddenWidgets: [...hidden], activeLayoutId: undefined } }
        }),

      setWidgetSpan: (id, span) =>
        set((s) => {
          const spans = { ...(s.settings.widgetSpans ?? {}) }
          if (!span) delete spans[id]
          else spans[id] = span
          return { settings: { ...s.settings, widgetSpans: spans, activeLayoutId: undefined } }
        }),

      /** Apply a saved dashboard layout by id. */
      applyDashboardLayout: (layoutId: string) =>
        set((s) => {
          const layouts = s.settings.dashboardLayouts ?? []
          const layout = layouts.find((l) => l.id === layoutId)
          if (!layout) return s
          return {
            settings: {
              ...s.settings,
              widgetOrder: [...layout.widgetOrder],
              hiddenWidgets: [...layout.hiddenWidgets],
              widgetSpans: layout.widgetSpans ? { ...layout.widgetSpans } : {},
              activeLayoutId: layout.id,
            },
          }
        }),

      /** Save current arrangement as a new named layout (or overwrite if id given). */
      saveDashboardLayout: (name: string, layoutId?: string) =>
        set((s) => {
          const layouts = [...(s.settings.dashboardLayouts ?? [])]
          const now = nowISO()
          if (layoutId) {
            const idx = layouts.findIndex((l) => l.id === layoutId)
            if (idx >= 0) {
              layouts[idx] = {
                ...layouts[idx],
                name: name.trim() || layouts[idx].name,
                widgetOrder: [...s.settings.widgetOrder],
                hiddenWidgets: [...s.settings.hiddenWidgets],
                widgetSpans: { ...(s.settings.widgetSpans ?? {}) },
                updatedAt: now,
              }
              return {
                settings: {
                  ...s.settings,
                  dashboardLayouts: layouts,
                  activeLayoutId: layoutId,
                },
              }
            }
          }
          const id = nid("layout")
          layouts.push({
            id,
            name: name.trim() || "Раскладка",
            widgetOrder: [...s.settings.widgetOrder],
            hiddenWidgets: [...s.settings.hiddenWidgets],
            widgetSpans: { ...(s.settings.widgetSpans ?? {}) },
            updatedAt: now,
          })
          return {
            settings: {
              ...s.settings,
              dashboardLayouts: layouts,
              activeLayoutId: id,
            },
          }
        }),

      /** Rename an existing layout without changing its arrangement. */
      renameDashboardLayout: (layoutId: string, name: string) =>
        set((s) => {
          const layouts = (s.settings.dashboardLayouts ?? []).map((l) =>
            l.id === layoutId ? { ...l, name: name.trim() || l.name, updatedAt: nowISO() } : l,
          )
          return { settings: { ...s.settings, dashboardLayouts: layouts } }
        }),

      /** Delete a layout. If it was active, clear activeLayoutId. */
      deleteDashboardLayout: (layoutId: string) =>
        set((s) => {
          const layouts = (s.settings.dashboardLayouts ?? []).filter((l) => l.id !== layoutId)
          const activeLayoutId =
            s.settings.activeLayoutId === layoutId ? undefined : s.settings.activeLayoutId
          return { settings: { ...s.settings, dashboardLayouts: layouts, activeLayoutId } }
        }),

      /** Reset live arrangement to the built-in default (all widgets, default order). */
      resetDashboardLayout: () =>
        set((s) => {
          const order = WIDGETS.map((w) => w.id)
          return {
            settings: {
              ...s.settings,
              widgetOrder: order,
              hiddenWidgets: [],
              widgetSpans: {},
              activeLayoutId: undefined,
            },
          }
        }),

      addTask: (input) => {
        const id = nid("task")
        const now = nowISO()
        const recurrenceRule = input.recurrenceRule ?? (
          input.repeat ? { frequency: input.repeat, interval: 1 } : undefined
        )
        const recurrenceStartDate = recurrenceRule
          ? input.recurrenceStartDate ?? input.occurrenceDate ?? input.scheduledDate ?? input.dueDate ?? dateTimeLocalDateKey(input.startAt, input.timezone) ?? localDateISO()
          : input.recurrenceStartDate
        const task: Task = {
          id,
          createdAt: now,
          updatedAt: now,
          title: input.title,
          status: input.status ?? "inbox",
          priority: input.priority ?? "none",
          description: input.description,
          dueDate: input.dueDate,
          scheduledDate: input.scheduledDate,
          calendarColor: input.calendarColor,
          allDay: input.allDay,
          startAt: input.startAt,
          endAt: input.endAt,
          projectId: input.projectId,
          directionId: input.directionId,
          estimatedMinutes: input.estimatedMinutes,
          tags: input.tags,
          projectIds: input.projectIds ?? (input.projectId ? [input.projectId] : undefined),
          parentId: input.parentId,
          dependsOn: input.dependsOn ?? [],
          repeat: input.repeat ?? (
            recurrenceRule?.frequency === "daily" || recurrenceRule?.frequency === "weekly"
              ? recurrenceRule.frequency
              : undefined
          ),
          recurrenceRule,
          recurrenceParentId: input.recurrenceParentId,
          occurrenceDate: input.occurrenceDate,
          occurrenceNumber: input.occurrenceNumber,
          recurrenceStartDate,
          recurrenceStartScheduledDate: recurrenceRule
            ? input.recurrenceStartScheduledDate ?? input.scheduledDate
            : input.recurrenceStartScheduledDate,
          recurrenceStartDueDate: recurrenceRule
            ? input.recurrenceStartDueDate ?? input.dueDate
            : input.recurrenceStartDueDate,
          recurrenceStartStartAt: recurrenceRule
            ? input.recurrenceStartStartAt ?? input.startAt
            : input.recurrenceStartStartAt,
          recurrenceStartEndAt: recurrenceRule
            ? input.recurrenceStartEndAt ?? input.endAt
            : input.recurrenceStartEndAt,
          skippedOccurrences: input.skippedOccurrences ?? [],
          reminders: input.reminders ?? [],
          links: input.links ?? [],
          contexts: input.contexts ?? [],
          history: [{ at: now, change: "Задача создана" }],
        }
        const repository = createTaskRepository(
          () => get().tasks,
          (tasks) => set({ tasks }),
        )
        const service = createTaskService(repository, taskEventBus, {
          now: nowISO,
          createId: (prefix) => nid(prefix),
          isDoneStatus: (status) => isDoneStatus(status, get().settings),
        })
        service.create(task, { source: "ui", correlationId: id })
        return id
      },

      importTasks: (tasks, conflictMode = "skip") => {
        const service = createStoreTaskService(
          () => get().tasks,
          (nextTasks) => set({ tasks: nextTasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        let created = 0
        let updated = 0
        let skipped = 0

        for (const task of tasks) {
          const existing = get().tasks.find((current) => current.id === task.id)
          if (existing) {
            if (conflictMode === "skip") {
              skipped += 1
              continue
            }
            const patch = Object.fromEntries(
              Object.entries(task).filter(([key]) => key !== "id" && key !== "createdAt" && key !== "updatedAt"),
            ) as Partial<Omit<Task, "id" | "createdAt" | "updatedAt">>
            const result = service.update(task.id, patch, { source: "import" })
            if (result) updated += 1
            else skipped += 1
          } else {
            service.create(task, { source: "import" })
            created += 1
          }
        }

        return { created, updated, skipped }
      },

      materializeTaskOccurrence: (occurrence) => {
        const seriesId = occurrence.recurrenceParentId
        const occurrenceDate = occurrence.occurrenceDate
        if (!seriesId || !occurrenceDate) return null

        const tasks = get().tasks
        const root = tasks.find((task) => task.id === seriesId)
        if (!root || root.deletedAt || root.archived || (!root.recurrenceRule && !root.repeat)) return null

        const existing = tasks.find((task) =>
          task.recurrenceParentId === seriesId && task.occurrenceDate === occurrenceDate
        )
        if (existing) return existing.id

        const id = nid("task")
        const now = nowISO()
        const materialized = buildMaterializedTaskOccurrence(occurrence, id, now)
        if (!materialized) return null

        const service = createStoreTaskService(
          () => get().tasks,
          (nextTasks) => set({ tasks: nextTasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.create(materialized, {
          source: "recurrence",
          correlationId: id,
          metadata: { seriesId, occurrenceDate },
        })
        return id
      },

      updateTask: (id, patch) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.update(id, patch)
      },

      setTaskStatus: (id, status) => {
        const before = get().tasks.find((task) => task.id === id)
        if (!before || before.status === status) return
        const now = nowISO()
        let createdOccurrenceId: string | undefined

        set((s) => {
          const current = s.tasks.find((task) => task.id === id)
          if (!current || current.status === status) return s

          const nextTasks = s.tasks.map((task) =>
            task.id === id
              ? {
                  ...task,
                  status,
                  completedAt: isDoneStatus(status, s.settings) ? now : undefined,
                  updatedAt: now,
                  history: [
                    ...(task.history ?? []),
                    { at: now, change: `Статус → ${s.settings.taskStatusLabels?.[status]?.trim() || STATUS_LABEL[status] || status}` },
                  ].slice(-100),
                }
              : task
          )

          if (isDoneStatus(status, s.settings) && !isDoneStatus(current.status, s.settings)) {
            const next = buildNextTaskOccurrence(current, now)
            if (next) {
              const seriesId = current.recurrenceParentId ?? current.id
              const alreadyCreated = s.tasks.some(
                (task) =>
                  (task.recurrenceParentId ?? task.id) === seriesId &&
                  task.occurrenceDate === next.occurrenceDate
              )
              if (!alreadyCreated) {
                createdOccurrenceId = nid("task")
                nextTasks.unshift({ ...next, id: createdOccurrenceId })
              }
            }
          }

          return { tasks: nextTasks }
        })

        const after = get().tasks.find((task) => task.id === id)
        if (!after) return
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (value) => isDoneStatus(value, get().settings),
        )
        const correlationId = service.publishCommittedChange(before, after, { source: "ui" }, now)

        if (createdOccurrenceId) {
          const createdOccurrence = get().tasks.find((task) => task.id === createdOccurrenceId)
          if (createdOccurrence) {
            publishStoreTaskEvent({
              type: "task.created",
              entityId: createdOccurrenceId,
              after: createdOccurrence,
              source: "recurrence",
              correlationId,
              occurredAt: now,
              metadata: {
                seriesId: before.recurrenceParentId ?? before.id,
                occurrenceDate: createdOccurrence.occurrenceDate ?? null,
              },
            })
          }
        }

        const wasDone = isDoneStatus(before.status, get().settings)
        const isDone = isDoneStatus(after.status, get().settings)
        if (!wasDone && isDone && (before.recurrenceRule || before.repeat)) {
          publishStoreTaskEvent({
            type: "recurring.instance.completed",
            entityId: id,
            before,
            after,
            source: "recurrence",
            correlationId,
            occurredAt: now,
            metadata: { occurrenceDate: before.occurrenceDate ?? before.scheduledDate ?? null },
          })
        }
      },

      updateRecurrenceSeries: (id, rule) => {
        const before = get().tasks.find((task) => task.id === id)
        const now = nowISO()
        let updatedCount = 0
        set((state) => {
          const result = updateRecurrenceSeriesTasks(state.tasks, id, rule, now)
          updatedCount = result.updatedCount
          return { tasks: result.tasks }
        })
        const after = get().tasks.find((task) => task.id === id)
        if (before && after && updatedCount > 0) {
          publishStoreTaskEvent({
            type: "task.recurrence.changed",
            entityId: id,
            before,
            after,
            source: "recurrence",
            correlationId: nid("corr"),
          })
        }
        return updatedCount
      },

      deleteCalendarRecurrence: (seriesId, occurrenceDate, scope) => {
        const before = get().tasks.find((task) => task.id === seriesId)
        if (!before) return false
        const now = nowISO()
        const result = deleteCalendarRecurrenceTasks(get().tasks, seriesId, occurrenceDate, scope, now)
        if (!result.updatedCount) return false
        set({tasks: result.tasks})
        const after = result.tasks.find((task) => task.id === seriesId)!
        publishStoreTaskEvent({ type: "task.recurrence.changed", entityId: seriesId, before, after, source: "recurrence", correlationId: nid("corr"), metadata: { seriesId, occurrenceDate, scope } })
        return true
      },

      skipVirtualTaskOccurrence: (seriesId, occurrenceDate) => {
        const before = get().tasks.find((task) => task.id === seriesId)
        if (!before) return false
        const now = nowISO()
        const result = skipRecurrenceOccurrenceTask(get().tasks, seriesId, occurrenceDate, now)
        if (result.updatedCount === 0) return false

        set({ tasks: result.tasks })
        const after = get().tasks.find((task) => task.id === seriesId)
        if (!after) return false

        const service = createStoreTaskService(
          () => get().tasks,
          (nextTasks) => set({ tasks: nextTasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        const correlationId = service.publishCommittedChange(
          before,
          after,
          { source: "recurrence", metadata: { seriesId, occurrenceDate } },
          now,
        )
        publishStoreTaskEvent({
          type: "recurring.instance.skipped",
          entityId: seriesId,
          before,
          after,
          source: "recurrence",
          correlationId,
          occurredAt: now,
          metadata: { seriesId, occurrenceDate },
        })
        return true
      },

      skipTaskOccurrence: (id) => {
        const before = get().tasks.find((task) => task.id === id)
        if (!before || before.deletedAt || before.archived) return false
        if (!before.recurrenceRule && !before.repeat) return false
        if (isDoneStatus(before.status, get().settings) || before.status === "cancelled") return false

        const now = nowISO()
        const occurrenceKey =
          before.occurrenceDate ?? before.scheduledDate ?? before.dueDate ?? now.slice(0, 10)
        const skippedOccurrences = [...new Set([...(before.skippedOccurrences ?? []), occurrenceKey])]
        const next = buildNextTaskOccurrence({ ...before, skippedOccurrences }, now)
        let createdOccurrenceId: string | undefined

        set((state) => {
          const nextTasks = state.tasks.map((task) =>
            task.id === id
              ? {
                  ...task,
                  status: "cancelled" as const,
                  completedAt: undefined,
                  skippedOccurrences,
                  updatedAt: now,
                  history: [
                    ...(task.history ?? []),
                    { at: now, change: `Повторение ${occurrenceKey} пропущено` },
                  ].slice(-100),
                }
              : task
          )
          if (next) {
            const seriesId = before.recurrenceParentId ?? before.id
            const exists = state.tasks.some(
              (task) =>
                (task.recurrenceParentId ?? task.id) === seriesId && task.occurrenceDate === next.occurrenceDate
            )
            if (!exists) {
              createdOccurrenceId = nid("task")
              nextTasks.unshift({ ...next, id: createdOccurrenceId })
            }
          }
          return { tasks: nextTasks }
        })

        const after = get().tasks.find((task) => task.id === id)
        if (after) {
          const service = createStoreTaskService(
            () => get().tasks,
            (tasks) => set({ tasks }),
            (value) => isDoneStatus(value, get().settings),
          )
          const correlationId = service.publishCommittedChange(before, after, { source: "recurrence" }, now)

          if (createdOccurrenceId) {
            const createdOccurrence = get().tasks.find((task) => task.id === createdOccurrenceId)
            if (createdOccurrence) {
              publishStoreTaskEvent({
                type: "task.created",
                entityId: createdOccurrenceId,
                after: createdOccurrence,
                source: "recurrence",
                correlationId,
                occurredAt: now,
                metadata: {
                  seriesId: before.recurrenceParentId ?? before.id,
                  occurrenceDate: createdOccurrence.occurrenceDate ?? null,
                },
              })
            }
          }

          publishStoreTaskEvent({
            type: "recurring.instance.skipped",
            entityId: id,
            before,
            after,
            source: "recurrence",
            correlationId,
            occurredAt: now,
            metadata: { occurrenceDate: occurrenceKey },
          })
        }
        return true
      },

      archiveTask: (id) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.archive(id)
      },

      restoreTask: (id) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.restore(id)
      },

      removeTask: (id) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.moveToTrash(id)
      },

      permanentlyDeleteTask: (id) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.permanentlyDelete(id)
      },

      setTaskParent: (id, parentId) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        return service.setParent(id, parentId)
      },

      addTaskDependency: (id, dependencyId) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        return service.addDependency(id, dependencyId)
      },

      removeTaskDependency: (id, dependencyId) => {
        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        service.removeDependency(id, dependencyId)
      },

      addFinanceTransaction: (input) => {
        const id = nid("txn")
        const now = nowISO()
        set((state) => ({
          transactions: [{ ...input, id, createdAt: now, updatedAt: now }, ...state.transactions],
        }))
        return id
      },

      updateFinanceTransaction: (id, patch) =>
        set((state) => ({
          transactions: state.transactions.map((transaction) =>
            transaction.id === id
              ? { ...transaction, ...patch, updatedAt: nowISO() }
              : transaction,
          ),
        })),

      removeFinanceTransaction: (id) =>
        set((state) => ({
          transactions: state.transactions.filter((transaction) => transaction.id !== id),
        })),

      addProject: (input) => {
        const id = nid("proj")
        const now = nowISO()
        set((s) => ({
          projects: [
            {
              id,
              createdAt: now,
              updatedAt: now,
              title: input.title,
              status: input.status ?? "active",
              priority: input.priority ?? "medium",
              directionId: input.directionId,
              description: input.description,
              startDate: input.startDate,
              dueDate: input.dueDate,
              progress: input.progress,
              progressMode: input.progressMode,
              progressWeights: input.progressWeights,
              nextStep: input.nextStep,
              notes: input.notes,
              stages: input.stages,
              parentProjectId: input.parentProjectId && canSetProjectParent(s.projects, id, input.parentProjectId)
                ? input.parentProjectId
                : undefined,
              history: [{ at: now, change: "Проект создан" }],
              tags: input.tags,
              archived: input.archived,
            },
            ...s.projects,
          ],
        }))
        return id
      },

      updateProject: (id, patch) =>
        set((s) => {
          const existing = s.projects.find((project) => project.id === id)
          if (!existing) return s

          const parentChanged = Object.prototype.hasOwnProperty.call(patch, "parentProjectId")
          if (parentChanged && !canSetProjectParent(s.projects, id, patch.parentProjectId)) {
            return {}
          }

          const labels: Record<string, string> = {
            title: "название",
            description: "описание",
            status: "статус",
            priority: "приоритет",
            directionId: "направление",
            startDate: "дата начала",
            dueDate: "дедлайн",
            progress: "прогресс",
            progressMode: "режим расчёта прогресса",
            progressWeights: "веса прогресса",
            nextStep: "следующий шаг",
            notes: "заметки",
            stages: "этапы",
            parentProjectId: "родительский проект",
            tags: "метки",
            archived: "архив",
          }
          const changedFields = Object.entries(patch)
            .filter(([key, value]) => key !== "history" && JSON.stringify(existing[key as keyof Project]) !== JSON.stringify(value))
            .map(([key]) => labels[key] ?? key)

          if (changedFields.length === 0) return s
          const now = nowISO()
          const history = appendProjectHistory(
            existing.history,
            now,
            `Изменено: ${changedFields.join(", ")}`,
          )

          return {
            projects: s.projects.map((project) =>
              project.id === id
                ? { ...project, ...patch, updatedAt: now, history }
                : project,
            ),
          }
        }),

      addDirection: (input) => {
        const id = nid("dir")
        const now = nowISO()
        set((s) => ({
          directions: [
            ...s.directions,
            {
              id,
              createdAt: now,
              updatedAt: now,
              title: input.title,
              color: input.color ?? "accent",
              order: s.directions.length,
              description: input.description,
              history: [{ at: now, change: "Направление создано" }],
            },
          ],
        }))
        return id
      },

      updateDirection: (id, patch) =>
        set((s) => {
          const existing = s.directions.find((direction) => direction.id === id)
          if (!existing) return s
          const changedFields = Object.entries(patch)
            .filter(([key, value]) => key !== "history" && JSON.stringify(existing[key as keyof Direction]) !== JSON.stringify(value))
            .map(([key]) => key === "title" ? "название" : key === "description" ? "описание" : key === "color" ? "цвет" : key)
          if (!changedFields.length) return s
          const now = nowISO()
          const change = "Изменено: " + changedFields.join(", ")
          const previousHistory = existing.history ?? []
          const last = previousHistory[previousHistory.length - 1]
          const recentSameChange = last && last.change === change && Date.parse(now) - Date.parse(last.at) < 120_000
          const history = recentSameChange
            ? [...previousHistory.slice(0, -1), { at: now, change }]
            : [...previousHistory, { at: now, change }].slice(-100)
          return {
            directions: s.directions.map((direction) => direction.id === id
              ? { ...direction, ...patch, updatedAt: now, history }
              : direction),
          }
        }),

      addHabit: (input) => {
        const id = nid("hab")
        const now = nowISO()
        set((s) => ({
          habits: [
            {
              id,
              createdAt: now,
              updatedAt: now,
              title: input.title,
              measurementType: input.measurementType ?? "boolean",
              unit: input.unit,
              targetValue: input.targetValue,
              schedule: input.schedule ?? { days: [1, 2, 3, 4, 5, 6, 0] },
              active: input.active ?? true,
              icon: input.icon,
              directionId: input.directionId,
              startDate: input.startDate,
              endDate: input.endDate,
              reminderTime: input.reminderTime,
              archived: input.archived,
            },
            ...s.habits,
          ],
        }))
        return id
      },

      updateHabit: (id, patch) =>
        set((s) => ({
          habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch, updatedAt: nowISO() } : h)),
        })),

      setHabitValue: (habitId, date, value) =>
        set((s) => {
          const existing = s.habitLogs.find((l) => l.habitId === habitId && l.date === date)
          const now = nowISO()
          if (existing) {
            return {
              habitLogs: s.habitLogs.map((l) =>
                l.id === existing.id
                  ? { ...l, value, skipped: false, skipReason: undefined, updatedAt: now }
                  : l
              ),
            }
          }
          return {
            habitLogs: [
              ...s.habitLogs,
              { id: nid("log"), createdAt: now, updatedAt: now, habitId, date, value },
            ],
          }
        }),

      skipHabit: (habitId, date, reason) =>
        set((s) => {
          const existing = s.habitLogs.find((l) => l.habitId === habitId && l.date === date)
          const now = nowISO()
          if (existing) {
            return {
              habitLogs: s.habitLogs.map((l) =>
                l.id === existing.id
                  ? { ...l, skipped: true, skipReason: reason, value: false, updatedAt: now }
                  : l
              ),
            }
          }
          return {
            habitLogs: [
              ...s.habitLogs,
              {
                id: nid("log"),
                createdAt: now,
                updatedAt: now,
                habitId,
                date,
                value: false,
                skipped: true,
                skipReason: reason,
              },
            ],
          }
        }),

      clearHabitLog: (habitId, date) =>
        set((s) => ({
          habitLogs: s.habitLogs.filter((l) => !(l.habitId === habitId && l.date === date)),
        })),

      upsertEntry: (date, patch) =>
        set((s) => {
          const now = nowISO()
          const existing = s.entries.find((e) => e.date === date)
          if (existing) {
            return {
              entries: s.entries.map((e) => (e.id === existing.id ? { ...e, ...patch, updatedAt: now } : e)),
            }
          }
          return {
            entries: [...s.entries, { id: nid("entry"), createdAt: now, updatedAt: now, date, ...patch }],
          }
        }),

      addGoal: (input) => {
        const id = nid("goal")
        const now = nowISO()
        set((s) => ({
          goals: [
            {
              id,
              createdAt: now,
              updatedAt: now,
              title: input.title,
              horizon: input.horizon ?? "monthly",
              status: input.status ?? "active",
              progress: input.progress ?? 0,
              description: input.description,
              targetDate: input.targetDate,
              projectIds: input.projectIds,
              directionId: input.directionId,
              notes: input.notes,
              actualResult: input.actualResult,
              outcome: input.outcome,
              archived: input.archived,
              measurementType: input.measurementType,
              targetValue: input.targetValue,
              currentValue: input.currentValue,
              unit: input.unit,
              milestones: input.milestones,
              history: [{ at: now, change: "Цель создана" }],
            },
            ...s.goals,
          ],
        }))
        return id
      },

      updateGoal: (id, patch) =>
        set((s) => {
          const existing = s.goals.find((goal) => goal.id === id)
          if (!existing) return {}

          const labels: Record<string, string> = {
            title: "название",
            description: "описание",
            horizon: "горизонт",
            status: "статус",
            progress: "прогресс",
            targetDate: "срок",
            projectIds: "связанные проекты",
            directionId: "направление",
            notes: "заметки",
            actualResult: "фактический результат",
            outcome: "исход",
            archived: "архив",
            measurementType: "тип цели",
            targetValue: "целевое значение",
            currentValue: "текущее значение",
            unit: "единица измерения",
            milestones: "контрольные точки",
          }
          const changedFields = Object.entries(patch)
            .filter(([key, value]) =>
              key !== "history" &&
              JSON.stringify(existing[key as keyof Goal]) !== JSON.stringify(value),
            )
            .map(([key]) => labels[key] ?? key)

          if (changedFields.length === 0) return {}
          const now = nowISO()
          const history = appendGoalHistory(
            existing.history,
            now,
            "Изменено: " + changedFields.join(", "),
          )

          return {
            goals: s.goals.map((goal) =>
              goal.id === id
                ? { ...goal, ...patch, updatedAt: now, history }
                : goal,
            ),
          }
        }),

      addLiterature: (input) => {
        const id = nid("book")
        const now = nowISO()
        set((s) => ({
          literature: [
            {
              id,
              createdAt: now,
              updatedAt: now,
              title: input.title,
              author: input.author,
              status: input.status ?? "want",
              rating: input.rating,
              notes: input.notes,
              notesUrl: input.notesUrl,
              startedAt: input.startedAt,
              finishedAt: input.finishedAt,
              tags: input.tags,
              directionId: input.directionId,
            },
            ...(s.literature ?? []),
          ],
        }))
        return id
      },

      updateLiterature: (id, patch) =>
        set((s) => ({
          literature: (s.literature ?? []).map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: nowISO() } : item,
          ),
        })),

      removeLiterature: (id) =>
        set((s) => ({
          literature: (s.literature ?? []).filter((item) => item.id !== id),
        })),

      startTimer: (input) => {
        const now = nowISO()
        const timerId = nid("timer")
        const kind = input?.kind ?? "focus"
        set({
          activeTimer: {
            timerId,
            kind,
            startedAt: now,
            sessionStartedAt: now,
            taskId: input?.taskId,
            projectId: input?.projectId,
            label: input?.title,
            accumulatedMs: 0,
          },
        })
        publishStoreTaskEvent({
          type: "time.started",
          entityType: "timer",
          entityId: timerId,
          source: "timer",
          correlationId: timerId,
          metadata: {
            timerId,
            taskId: input?.taskId ?? null,
            kind,
            startedAt: now,
          },
        })
      },

      startPomodoro: (input) => {
        const now = nowISO()
        const timerId = nid("timer")
        const pomodoroId = nid("pomodoro")
        const config = normalizePomodoroSettings(get().settings.pomodoro)
        const phaseDurationMs = getPomodoroPhaseDurationMs("focus", config)
        set({
          activeTimer: {
            timerId,
            pomodoroId,
            kind: "focus",
            startedAt: now,
            sessionStartedAt: now,
            taskId: input?.taskId,
            projectId: input?.projectId,
            label: input?.title ?? "Pomodoro · Фокус",
            accumulatedMs: 0,
            pomodoro: {
              phase: "focus",
              completedFocusCycles: 0,
              phaseDurationMs,
              cyclesBeforeLongBreak: config.cyclesBeforeLongBreak,
              autoStartNext: config.autoStartNext,
            },
          },
        })
        publishStoreTaskEvent({
          type: "time.started",
          entityType: "timer",
          entityId: timerId,
          source: "timer",
          correlationId: pomodoroId,
          metadata: {
            timerId,
            pomodoroId,
            taskId: input?.taskId ?? null,
            kind: "focus",
            phase: "focus",
            startedAt: now,
          },
        })
        publishStoreTaskEvent({
          type: "pomodoro.started",
          entityType: "pomodoro",
          entityId: pomodoroId,
          source: "timer",
          correlationId: pomodoroId,
          metadata: {
            timerId,
            taskId: input?.taskId ?? null,
            phase: "focus",
            phaseDurationMs,
            cyclesBeforeLongBreak: config.cyclesBeforeLongBreak,
            autoStartNext: config.autoStartNext,
          },
        })
      },

      advancePomodoro: (force = false) => {
        const current = get().activeTimer
        const plan = current?.pomodoro
        if (!current || !plan) return

        const elapsedMs = Math.max(
          0,
          (current.accumulatedMs ?? 0) +
            (current.pausedAt ? 0 : Date.now() - new Date(current.startedAt).getTime()),
        )
        const reachedEnd = elapsedMs >= plan.phaseDurationMs
        if (!force && !reachedEnd) return

        // Without auto-start, pause at the exact phase boundary and wait for confirmation.
        if (!force && !plan.autoStartNext) {
          const pausedAt = nowISO()
          set({
            activeTimer: {
              ...current,
              pausedAt,
              accumulatedMs: plan.phaseDurationMs,
            },
          })
          const timerId = current.timerId ?? current.sessionStartedAt ?? current.startedAt
          const correlationId = current.pomodoroId ?? timerId
          publishStoreTaskEvent({
            type: "time.paused",
            entityType: "timer",
            entityId: timerId,
            source: "timer",
            correlationId,
            metadata: {
              timerId,
              pomodoroId: current.pomodoroId ?? null,
              taskId: current.taskId ?? null,
              phase: plan.phase,
              reason: "phase_boundary",
              pausedAt,
            },
          })
          return
        }

        const now = nowISO()
        const recordedMs = Math.min(elapsedMs, plan.phaseDurationMs)
        const session: TimeSession | null = recordedMs >= 1_000
          ? {
              id: nid("sess"),
              createdAt: now,
              updatedAt: now,
              kind: plan.phase === "focus" ? "focus" : "break",
              startedAt: current.sessionStartedAt ?? current.startedAt,
              endedAt: now,
              taskId: current.taskId,
              projectId: current.projectId,
              title: current.label ?? (plan.phase === "focus" ? "Pomodoro · Фокус" : "Pomodoro · Перерыв"),
              durationMinutes: Math.max(1, Math.round(recordedMs / 60_000)),
            }
          : null

        const next = getNextPomodoroPhase(
          plan.phase,
          plan.completedFocusCycles,
          plan.cyclesBeforeLongBreak,
        )
        const config = normalizePomodoroSettings(get().settings.pomodoro)
        const nextKind: SessionKind = next.phase === "focus" ? "focus" : "break"
        const nextLabel = next.phase === "focus"
          ? "Pomodoro · Фокус"
          : next.phase === "long_break"
            ? "Pomodoro · Длинный перерыв"
            : "Pomodoro · Короткий перерыв"
        const nextTimerId = nid("timer")
        const pomodoroId = current.pomodoroId ?? current.timerId ?? current.sessionStartedAt ?? current.startedAt
        const nextActive = {
          timerId: nextTimerId,
          pomodoroId,
          kind: nextKind,
          startedAt: now,
          sessionStartedAt: now,
          taskId: current.taskId,
          projectId: current.projectId,
          label: nextLabel,
          accumulatedMs: 0,
          pomodoro: {
            ...next,
            phaseDurationMs: getPomodoroPhaseDurationMs(next.phase as PomodoroPhase, config),
            cyclesBeforeLongBreak: plan.cyclesBeforeLongBreak,
            autoStartNext: plan.autoStartNext,
          },
        }

        set((state) => {
          const tasks = session?.kind === "focus" && session.taskId
            ? state.tasks.map((task) =>
                task.id === session.taskId
                  ? {
                      ...task,
                      actualMinutes: (task.actualMinutes ?? 0) + session.durationMinutes,
                      updatedAt: now,
                    }
                  : task,
              )
            : state.tasks
          return {
            sessions: session ? [session, ...state.sessions] : state.sessions,
            tasks,
            activeTimer: nextActive,
          }
        })

        const currentTimerId = current.timerId ?? current.sessionStartedAt ?? current.startedAt
        const pomodoroCorrelationId = current.pomodoroId ?? currentTimerId
        if (session) {
          publishStoreTaskEvent({
            type: "time.stopped",
            entityType: "time_session",
            entityId: session.id,
            source: "timer",
            correlationId: pomodoroCorrelationId,
            metadata: {
              timerId: currentTimerId,
              pomodoroId: current.pomodoroId ?? null,
              taskId: session.taskId ?? null,
              kind: session.kind,
              durationMinutes: session.durationMinutes,
              phase: plan.phase,
              sessionSaved: true,
            },
          })
        }
        publishStoreTaskEvent({
          type: reachedEnd ? "pomodoro.completed" : "pomodoro.interrupted",
          entityType: "pomodoro",
          entityId: pomodoroCorrelationId,
          source: "timer",
          correlationId: pomodoroCorrelationId,
          metadata: {
            timerId: currentTimerId,
            taskId: current.taskId ?? null,
            phase: plan.phase,
            durationMs: recordedMs,
            plannedDurationMs: plan.phaseDurationMs,
            sessionId: session?.id ?? null,
            completedFocusCycles: plan.completedFocusCycles,
            reason: reachedEnd ? "phase_completed" : "skipped",
          },
        })
        publishStoreTaskEvent({
          type: "time.started",
          entityType: "timer",
          entityId: nextTimerId,
          source: "timer",
          correlationId: pomodoroCorrelationId,
          metadata: {
            timerId: nextTimerId,
            pomodoroId: pomodoroCorrelationId,
            taskId: current.taskId ?? null,
            kind: nextKind,
            phase: next.phase,
            startedAt: now,
          },
        })
      },

      pauseTimer: () => {
        const current = get().activeTimer
        if (!current || current.pausedAt) return
        const now = nowISO()
        const started = new Date(current.startedAt).getTime()
        const accumulated = (current.accumulatedMs ?? 0) + (Date.now() - started)
        set({
          activeTimer: {
            ...current,
            timerId: current.timerId ?? current.sessionStartedAt ?? current.startedAt,
            pausedAt: now,
            accumulatedMs: accumulated,
          },
        })
        const timerId = current.timerId ?? current.sessionStartedAt ?? current.startedAt
        publishStoreTaskEvent({
          type: "time.paused",
          entityType: "timer",
          entityId: timerId,
          source: "timer",
          correlationId: current.pomodoroId ?? timerId,
          metadata: {
            timerId,
            pomodoroId: current.pomodoroId ?? null,
            taskId: current.taskId ?? null,
            pausedAt: now,
          },
        })
      },

      resumeTimer: () => {
        const current = get().activeTimer
        if (!current?.pausedAt) return
        const now = nowISO()
        const timerId = current.timerId ?? current.sessionStartedAt ?? current.startedAt
        set({
          activeTimer: {
            ...current,
            timerId,
            startedAt: now,
            pausedAt: undefined,
          },
        })
        publishStoreTaskEvent({
          type: "time.resumed",
          entityType: "timer",
          entityId: timerId,
          source: "timer",
          correlationId: current.pomodoroId ?? timerId,
          metadata: {
            timerId,
            pomodoroId: current.pomodoroId ?? null,
            taskId: current.taskId ?? null,
            resumedAt: now,
          },
        })
      },

      stopTimer: () => {
        const s = get()
        if (!s.activeTimer) return null
        const now = nowISO()
        const started = new Date(s.activeTimer.startedAt).getTime()
        let ms = s.activeTimer.accumulatedMs ?? 0
        if (!s.activeTimer.pausedAt) ms += Date.now() - started
        const durationMinutes = Math.max(1, Math.round(ms / 60000))
        const session: TimeSession = {
          id: nid("sess"),
          createdAt: now,
          updatedAt: now,
          kind: s.activeTimer.kind,
          startedAt: s.activeTimer.sessionStartedAt ?? s.activeTimer.startedAt,
          endedAt: now,
          taskId: s.activeTimer.taskId,
          projectId: s.activeTimer.projectId,
          title: s.activeTimer.label,
          durationMinutes,
        }
        set((state) => {
          const tasks = state.activeTimer?.taskId && state.activeTimer.kind === "focus"
            ? state.tasks.map((t) =>
                t.id === state.activeTimer!.taskId
                  ? {
                      ...t,
                      actualMinutes: (t.actualMinutes ?? 0) + durationMinutes,
                      updatedAt: now,
                    }
                  : t
              )
            : state.tasks
          return {
            sessions: [session, ...state.sessions],
            activeTimer: null,
            tasks,
          }
        })
        const timerId = s.activeTimer.timerId ?? s.activeTimer.sessionStartedAt ?? s.activeTimer.startedAt
        const correlationId = s.activeTimer.pomodoroId ?? timerId
        publishStoreTaskEvent({
          type: "time.stopped",
          entityType: "time_session",
          entityId: session.id,
          source: "timer",
          correlationId,
          metadata: {
            timerId,
            pomodoroId: s.activeTimer.pomodoroId ?? null,
            taskId: session.taskId ?? null,
            kind: session.kind,
            durationMinutes: session.durationMinutes,
            sessionSaved: true,
            reason: "user_stopped",
          },
        })
        if (s.activeTimer.pomodoro) {
          const phaseCompleted = ms >= s.activeTimer.pomodoro.phaseDurationMs
          publishStoreTaskEvent({
            type: phaseCompleted ? "pomodoro.completed" : "pomodoro.interrupted",
            entityType: "pomodoro",
            entityId: correlationId,
            source: "timer",
            correlationId,
            metadata: {
              timerId,
              taskId: session.taskId ?? null,
              phase: s.activeTimer.pomodoro.phase,
              durationMs: Math.min(ms, s.activeTimer.pomodoro.phaseDurationMs),
              plannedDurationMs: s.activeTimer.pomodoro.phaseDurationMs,
              sessionId: session.id,
              reason: phaseCompleted ? "phase_completed_then_stopped" : "timer_stopped",
            },
          })
        }
        return session.id
      },

      updateTimeSession: (id, patch) => {
        let updated = false
        let previousSession: TimeSession | undefined
        let updatedSession: TimeSession | undefined
        set((state) => {
          const result = correctTimeSession(state.sessions, id, patch, nowISO())
          if (!result) return state
          updated = true
          previousSession = result.previous
          updatedSession = result.updated
          const durationDelta = result.updated.durationMinutes - result.previous.durationMinutes
          const tasks = result.previous.taskId && result.previous.kind === "focus"
            ? state.tasks.map((task) =>
                task.id === result.previous.taskId
                  ? {
                      ...task,
                      actualMinutes: Math.max(0, (task.actualMinutes ?? 0) + durationDelta),
                      updatedAt: result.updated.updatedAt,
                    }
                  : task,
              )
            : state.tasks
          return { sessions: result.sessions, tasks }
        })
        if (updated && previousSession && updatedSession) {
          publishStoreTaskEvent({
            type: "time.session.corrected",
            entityType: "time_session",
            entityId: id,
            source: "ui",
            correlationId: id,
            metadata: {
              taskId: updatedSession.taskId ?? null,
              kind: updatedSession.kind,
              previousDurationMinutes: previousSession.durationMinutes,
              durationMinutes: updatedSession.durationMinutes,
              durationDeltaMinutes: updatedSession.durationMinutes - previousSession.durationMinutes,
              titleChanged: previousSession.title !== updatedSession.title,
              timeRangeChanged:
                previousSession.startedAt !== updatedSession.startedAt ||
                previousSession.endedAt !== updatedSession.endedAt,
            },
          })
        }
        return updated
      },

      markReminderTriggered: (input) => {
        const state = get()
        const task = state.tasks.find((item) => item.id === input.taskId)
        const reminder = task?.reminders?.find((item) => item.id === input.reminderId)
        if (
          !task ||
          task.archived ||
          task.deletedAt ||
          isDoneStatus(task.status, state.settings) ||
          task.status === "cancelled" ||
          !reminder ||
          reminder.lastTriggeredAt
        ) return false

        const scheduledAt = getTaskReminderTimestamp(task, reminder)
        if (scheduledAt == null || scheduledAt !== input.scheduledAt) return false

        const service = createStoreTaskService(
          () => get().tasks,
          (tasks) => set({ tasks }),
          (status) => isDoneStatus(status, get().settings),
        )
        const updated = service.update(
          task.id,
          {
            reminders: task.reminders?.map((item) =>
              item.id === input.reminderId
                ? { ...item, lastTriggeredAt: input.triggeredAt }
                : item,
            ),
          },
          { source: "system" },
        )
        if (!updated) return false

        publishStoreTaskEvent(createReminderTriggeredEventInput(input))
        return true
      },

      setTimerIntent: (taskId) => set({ timerIntent: taskId }),

      addAutomationRule: (input) => {
        const now = nowISO()
        const id = nid("automation")
        set((state) => ({
          automationRules: [...(state.automationRules ?? []), { ...input, id, createdAt: now, updatedAt: now }],
        }))
        return id
      },
      updateAutomationRule: (id, patch) =>
        set((state) => ({
          automationRules: (state.automationRules ?? []).map((rule) =>
            rule.id === id ? { ...rule, ...patch, id, updatedAt: nowISO() } : rule
          ),
        })),
      removeAutomationRule: (id) =>
        set((state) => ({
          automationRules: (state.automationRules ?? []).filter((rule) => rule.id !== id),
        })),
      clearAutomationRuns: () => set({ automationRuns: [] }),

      runDueAutomations: () => {
        const state = get()
        const nowDate = new Date()
        const now = nowISO()
        const today = nowDate.toISOString().slice(0, 10)
        const rules = state.automationRules ?? []

        const dueRules = rules.filter((rule) => rule.enabled && rule.trigger === "task.due")
        if (dueRules.length > 0) {
          for (const task of getTasksDueForAutomation(state.tasks, state.automationRuns ?? [], nowDate)) {
            const eventId = `automation:task.due:${task.id}:${today}`
            publishStoreTaskEvent({
              type: "task.due",
              entityId: task.id,
              after: task,
              source: "system",
              correlationId: eventId,
              eventId,
              occurredAt: now,
              metadata: { dueDate: task.dueDate ?? null },
            })
          }
        }

        const dueSoonRules = rules.filter((rule) => rule.enabled && rule.trigger === "task.due_soon")
        if (dueSoonRules.length === 0) return
        const dueSoonIds = new Set<string>()
        for (const rule of dueSoonRules) {
          const days = rule.daysBefore ?? 1
          for (const task of getTasksDueSoonForAutomation(state.tasks, state.automationRuns ?? [], days, nowDate)) {
            dueSoonIds.add(task.id)
          }
        }
        for (const task of state.tasks) {
          if (!dueSoonIds.has(task.id)) continue
          const eventId = `automation:task.due_soon:${task.id}:${today}`
          publishStoreTaskEvent({
            type: "task.due_soon",
            entityId: task.id,
            after: task,
            source: "system",
            correlationId: eventId,
            eventId,
            occurredAt: now,
            metadata: { dueDate: task.dueDate ?? null },
          })
        }
      },
    }),
    {
      name: PROFILE_STORAGE_KEY,
      merge: (persisted, current) => {
        const raw = { ...current, ...(persisted as Partial<Store>) } as Partial<Store>
        const migrated = migratePersistedData(raw)
        return {
          ...current,
          ...migrated.data,
          automationRules: migrated.data.automationRules ?? [],
          automationRuns: migrated.data.automationRuns ?? [],
          literature: migrated.data.literature ?? [],
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }
      },
      onRehydrateStorage: () => (state) => {
        if (state && !state.hydrated) state.markHydrated()
      },
    }
  )
)


if (typeof window !== "undefined" && useNexora.persist) {
  window.addEventListener("storage", (event) => {
    if (event.key === PROFILE_STORAGE_KEY && event.storageArea === window.localStorage && event.newValue !== null) {
      void useNexora.persist.rehydrate()
    }
  })
}

// Bridge committed task-domain events into the automation engine.
// Events emitted by automation actions are ignored by the adapter to prevent recursion.
const taskAutomationEventAdapter = new TaskAutomationEventAdapter(taskEventBus, {
  getState: () => {
    const state = useNexora.getState()
    return {
      tasks: state.tasks,
      automationRules: state.automationRules ?? [],
      automationRuns: state.automationRuns ?? [],
    }
  },
  commit: (tasks, automationRuns) => useNexora.setState({ tasks, automationRuns }),
  publishCommittedChange: (before, after, event) => {
    const service = createStoreTaskService(
      () => useNexora.getState().tasks,
      (tasks) => useNexora.setState({ tasks }),
      (status) => isDoneStatus(status, useNexora.getState().settings),
    )
    service.publishCommittedChange(
      before,
      after,
      { source: "automation", correlationId: event.correlationId },
      event.occurredAt,
    )
  },
})
taskAutomationEventAdapter.start()
replayPendingTaskEvents()
