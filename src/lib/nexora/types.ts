import type { TaskAutomationRule, TaskAutomationRun } from "./automations"

export type ID = string

/** Built-in status keys kept for backward compatibility. */
export type BuiltinTaskStatus =
  | "inbox"
  | "planned"
  | "in_progress"
  | "waiting"
  | "done"
  | "cancelled"

/** Task status id: built-in key or custom id (e.g. custom_review). */
export type TaskStatus = BuiltinTaskStatus | (string & {})

export type BuiltinPriority = "none" | "low" | "medium" | "high" | "critical"

/** Priority id: built-in key or custom id. */
export type Priority = BuiltinPriority | (string & {})

/** User-configurable status definition. */
export interface StatusDefinition {
  id: string
  label: string
  category: "open" | "done" | "cancelled"
  order: number
  hidden?: boolean
  builtin?: boolean
}

export interface PriorityDefinition {
  id: string
  label: string
  order: number
  hidden?: boolean
  builtin?: boolean
}
export type Repeat = "daily" | "weekly"
export type Horizon = "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "long_term"
export type ProjectStatus = "active" | "on_hold" | "completed" | "cancelled"
export type GoalStatus = "active" | "completed" | "abandoned"
export type ThemeMode = "light" | "dark" | "system"
export type Measurement = "boolean" | "number" | "duration"
export type DirectionColor = "accent" | "ok" | "warn"
export type SessionKind = "free" | "focus" | "break"
export type PomodoroPhase = "focus" | "short_break" | "long_break"

export interface PomodoroSettings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  cyclesBeforeLongBreak: number
  autoStartNext: boolean
  soundEnabled?: boolean
  notifyOnPhaseEnd?: boolean
}

export interface ActivePomodoroState {
  phase: PomodoroPhase
  completedFocusCycles: number
  phaseDurationMs: number
  cyclesBeforeLongBreak: number
  autoStartNext: boolean
}

export interface HistoryNote {
  at: string
  change: string
}

export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly"

export interface RecurrenceByDay {
  weekday: number
  ordinal?: number
}

export interface RecurrenceRule {
  frequency: RecurrenceFrequency
  interval: number
  weekdays?: number[]
  byDay?: RecurrenceByDay[]
  byMonthDay?: number[]
  byMonth?: number[]
  weekStart?: number
  excludeDates?: string[]
  count?: number
  until?: string
}

export interface TaskReminder {
  id: ID
  minutesBefore?: number
  at?: string
  enabled: boolean
  anchor?: "start" | "due"
  lastTriggeredAt?: string
}

export interface TaskLink {
  id: ID
  title: string
  url: string
}

export interface Task {
  id: ID
  createdAt: string
  updatedAt: string
  archived?: boolean
  archivedAt?: string
  deletedAt?: string
  completedAt?: string
  title: string
  description?: string
  status: TaskStatus
  priority: Priority
  dueDate?: string
  scheduledDate?: string
  startAt?: string
  endAt?: string
  allDay?: boolean
  timezone?: string
  projectId?: string
  projectIds?: ID[]
  directionId?: string
  parentId?: ID
  dependsOn?: ID[]
  estimatedMinutes?: number
  estimateMinutes?: number
  actualMinutes?: number
  notes?: string
  repeat?: Repeat
  recurrenceRule?: RecurrenceRule
  recurrenceParentId?: ID
  recurrenceOverride?: boolean
  occurrenceDate?: string
  occurrenceNumber?: number
  recurrenceStartDate?: string
  recurrenceStartScheduledDate?: string
  recurrenceStartDueDate?: string
  recurrenceStartStartAt?: string
  recurrenceStartEndAt?: string
  skippedOccurrences?: string[]
  tags?: string[]
  contexts?: string[]
  reminders?: TaskReminder[]
  links?: TaskLink[]
  history?: HistoryNote[]
}

export interface Direction {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  color: DirectionColor
  order: number
  description?: string
}

export interface Project {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  description?: string
  status: ProjectStatus
  priority: Priority
  directionId?: string
  dueDate?: string
  progress?: number
  archived?: boolean
  tags?: string[]
}

export interface Habit {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  measurementType: Measurement
  unit?: string
  targetValue?: number
  schedule: { days: number[] }
  active: boolean
  icon?: string
  directionId?: string
  startDate?: string
  endDate?: string
  archived?: boolean
}

export interface HabitLog {
  id: ID
  createdAt: string
  updatedAt: string
  habitId: ID
  date: string
  value: number | boolean
  skipped?: boolean
  skipReason?: string
}

export interface Reflection {
  wentWell?: string
  improve?: string
  gratitude?: string
  wins?: string
}

/** User-defined wellbeing scale (PRODUCT_SPECIFICATION §5.1). */
export interface WellbeingMetricDefinition {
  id: string
  label: string
  kind: "number"
  min: number
  max: number
  order: number
  legacyKey?: "mood" | "energy"
  hidden?: boolean
}

export interface DailyEntry {
  id: ID
  createdAt: string
  updatedAt: string
  date: string
  mood?: number
  energy?: number
  /** Custom metric values keyed by WellbeingMetricDefinition.id */
  metrics?: Record<string, number>
  notes?: string
  wins?: string
  lessons?: string
  freeThoughts?: string
  reflection?: Reflection
  focus?: string
  tomorrowFocus?: string
  tomorrowNotes?: string
}

export interface Goal {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  horizon: Horizon
  status: GoalStatus
  progress: number
  archived?: boolean
  description?: string
  targetDate?: string
  projectIds?: ID[]
  notes?: string
  directionId?: string
  actualResult?: string
  outcome?: "achieved" | "partial" | "missed" | "abandoned"
}

export type ReadingStatus = "want" | "reading" | "paused" | "done" | "dropped"

export interface ReadingItem {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  author?: string
  status: ReadingStatus
  rating?: number
  notes?: string
  notesUrl?: string
  startedAt?: string
  finishedAt?: string
  tags?: string[]
  directionId?: string
  archived?: boolean
}

export interface TimeSession {
  id: ID
  createdAt: string
  updatedAt: string
  kind: SessionKind
  startedAt: string
  endedAt: string
  taskId?: ID
  title?: string
  durationMinutes: number
}

export interface ActiveTimer {
  timerId?: ID
  pomodoroId?: ID
  kind: SessionKind
  startedAt: string
  sessionStartedAt?: string
  taskId?: ID
  label?: string
  accumulatedMs?: number
  pausedAt?: string
  pomodoro?: ActivePomodoroState
}

export interface DashboardLayout {
  id: string
  name: string
  widgetOrder: string[]
  hiddenWidgets: string[]
  widgetSpans?: Record<string, string>
  updatedAt?: string
}

export type NexoraModuleId =
  | "tasks"
  | "calendar"
  | "projects"
  | "habits"
  | "goals"
  | "literature"
  | "weekly"
  | "journal"
  | "timer"
  | "analytics"

export interface Settings {
  taskStatusLabels?: Partial<Record<string, string>>
  taskPriorityLabels?: Partial<Record<string, string>>
  taskStatuses?: StatusDefinition[]
  taskPriorities?: PriorityDefinition[]
  notificationsEnabled?: boolean
  pomodoro?: PomodoroSettings
  calendarSnapMinutes?: 15 | 30 | 60
  calendarPixelsPerHour?: number
  calendarFitToWindow?: boolean
  initialized: boolean
  theme: ThemeMode
  accent: string
  displayName: string
  weekStartsOn: 0 | 1
  widgetOrder: string[]
  hiddenWidgets: string[]
  widgetSpans?: Record<string, string>
  dashboardLayouts?: DashboardLayout[]
  activeLayoutId?: string
  enabledModules?: Partial<Record<NexoraModuleId, boolean>>
  /** Catalog of wellbeing scales for the journal (§5.1). */
  wellbeingMetrics?: WellbeingMetricDefinition[]
}

export interface Persisted {
  schemaVersion?: number
  directions: Direction[]
  projects: Project[]
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  entries: DailyEntry[]
  goals: Goal[]
  literature: ReadingItem[]
  sessions: TimeSession[]
  activeTimer: ActiveTimer | null
  settings: Settings
  automationRules?: TaskAutomationRule[]
  automationRuns?: TaskAutomationRun[]
}
