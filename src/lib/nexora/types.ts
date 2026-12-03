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
  /** Semantic role: open work, completed, or cancelled. */
  category: "open" | "done" | "cancelled"
  order: number
  /** Hidden statuses stay on existing tasks but are not offered in pickers. */
  hidden?: boolean
  /** True for the six default statuses shipped with Nexora. */
  builtin?: boolean
}

/** User-configurable priority definition. */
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
export type CalendarViewMode = "year" | "month" | "week" | "days" | "day" | "list" | "agenda"
export type CalendarEventColorMode = "priority" | "status" | "project"
export type Measurement = "boolean" | "number" | "duration"
export type DirectionColor = "accent" | "ok" | "warn"
export type SessionKind = "free" | "focus" | "break"

export type FinanceKind = "income" | "expense"
export type FinanceCurrency = string

export interface FinanceTransaction {
  id: ID
  kind: FinanceKind
  amount: number
  currency: FinanceCurrency
  category: string
  date: string
  description?: string
  projectId?: ID
  directionId?: ID
  createdAt: string
  updatedAt: string
}

export type ReminderKind =
  | "task_due"
  | "task_overdue"
  | "habit_today"
  | "journal_empty"
  | "weekly_review"
  | "goal_review"
  | "project_stale"

export type ReminderPreferences = Partial<Record<ReminderKind, boolean>>

export type PomodoroPhase = "focus" | "short_break" | "long_break"

export interface PomodoroSettings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  cyclesBeforeLongBreak: number
  autoStartNext: boolean
  /** Play a short chime when a Pomodoro phase ends (app open). Default true. */
  soundEnabled?: boolean
  /** Show a browser notification when a Pomodoro phase ends (if permission granted). Default true. */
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
  /** Sunday = 0, Monday = 1, ... Saturday = 6. */
  weekday: number
  /** RFC 5545 ordinal: 1..5 or -1..-5 (last). */
  ordinal?: number
}

export interface RecurrenceRule {
  frequency: RecurrenceFrequency
  interval: number
  /** Legacy weekly selector retained for existing Nexora profiles. */
  weekdays?: number[]
  /** RFC 5545 BYDAY selectors, including ordinal weekdays for monthly/yearly rules. */
  byDay?: RecurrenceByDay[]
  /** RFC 5545 BYMONTHDAY values; negative values count backward from month end. */
  byMonthDay?: number[]
  /** RFC 5545 BYMONTH values (1..12). */
  byMonth?: number[]
  /** RFC 5545 BYSETPOS positions within the FREQ interval (1..366 or -366..-1). */
  bySetPos?: number[]
  /** RFC 5545 WKST; Sunday = 0, Monday = 1, ... Saturday = 6. */
  weekStart?: number
  /** RFC 5545 EXDATE values, stored as date-only YYYY-MM-DD strings. */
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
  /** True when a user explicitly detached this occurrence for one-off edits. */
  recurrenceOverride?: boolean
  occurrenceDate?: string
  occurrenceNumber?: number
  recurrenceStartDate?: string
  recurrenceStartScheduledDate?: string
  recurrenceStartDueDate?: string
  /** Original time-block anchors for generated occurrences; keeps wall-clock time stable across a series. */
  recurrenceStartStartAt?: string
  recurrenceStartEndAt?: string
  skippedOccurrences?: string[]
  tags?: string[]
  contexts?: string[]
  reminders?: TaskReminder[]
  links?: TaskLink[]
  history?: HistoryNote[]
}

export interface ProjectJournalEntry {
  id: ID
  date: string
  text: string
  createdAt: string
}

export interface Direction {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  color: DirectionColor
  order: number
  description?: string
  journal?: ProjectJournalEntry[]
  history?: HistoryNote[]
}

/** Reusable milestone item for a project stage or goal checkpoint. */
export interface Milestone {
  id: ID
  title: string
  completed: boolean
  dueDate?: string
  completedAt?: string
}

export type GoalMeasurementType = "qualitative" | "quantitative"

export type ProjectProgressMode = "tasks" | "stages" | "manual" | "combined"

export interface ProjectProgressWeights {
  tasks: number
  stages: number
  manual: number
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
  startDate?: string
  dueDate?: string
  /** Optional manual progress input (0..100), used by manual/combined modes. */
  progress?: number
  /** Absent on legacy projects: manual when progress exists, otherwise tasks. */
  progressMode?: ProjectProgressMode
  /** Relative weights for available components when progressMode is combined. */
  progressWeights?: ProjectProgressWeights
  nextStep?: string
  notes?: string
  stages?: Milestone[]
  /** Parent project for a nested project hierarchy. */
  parentProjectId?: ID
  /** Last user-visible changes, newest at the end. */
  history?: HistoryNote[]
  archived?: boolean
  tags?: string[]
  journal?: ProjectJournalEntry[]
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
  /** Optional local time (HH:mm) for a daily browser reminder. */
  reminderTime?: string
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
  /** Numeric scale; boolean reserved for future. */
  kind: "number"
  min: number
  max: number
  order: number
  /** Maps to legacy DailyEntry.mood / energy when set. */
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
  /** Main result / focus for the next day (§5.1). */
  tomorrowFocus?: string
  /** Prep notes for tomorrow (§5.1). */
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
  /** Factual outcome when completed/abandoned/overdue — never auto-rewritten as success. */
  actualResult?: string
  /** Explicit outcome label chosen by the user. */
  outcome?: "achieved" | "partial" | "missed" | "abandoned"
  measurementType?: GoalMeasurementType
  targetValue?: number
  currentValue?: number
  unit?: string
  milestones?: Milestone[]
  /** Last user-visible goal changes, newest at the end. */
  history?: HistoryNote[]
}

/** Literature / reading list item (PRODUCT_SPECIFICATION §15.4). */
export type ReadingStatus = "want" | "reading" | "paused" | "done" | "dropped"

export interface ReadingItem {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  author?: string
  status: ReadingStatus
  /** 1..5 optional rating */
  rating?: number
  notes?: string
  /** Link to notes / conspectus URL or local ref */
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
  projectId?: ID
  title?: string
  durationMinutes: number
}

export interface ActiveTimer {
  /** Stable ID for the current timer phase; absent on legacy persisted timers. */
  timerId?: ID
  /** Stable ID shared by all phases of one Pomodoro sequence. */
  pomodoroId?: ID
  kind: SessionKind
  startedAt: string
  sessionStartedAt?: string
  taskId?: ID
  projectId?: ID
  label?: string
  accumulatedMs?: number
  pausedAt?: string
  pomodoro?: ActivePomodoroState
}

/** Named dashboard layout preset (PRODUCT_SPECIFICATION §3.2). */
export interface DashboardLayout {
  id: string
  name: string
  widgetOrder: string[]
  hiddenWidgets: string[]
  /** Optional per-widget grid span hints, e.g. { week: "md:col-span-2" }. */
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
  | "finance"

/** User-authored focus and capacity settings for one calendar week. */
export interface WeeklyPlanningPreferences {
  /** ISO date of the first day in the week, respecting the user's weekStartsOn setting. */
  weekStartDate: string
  focusDirectionIds: ID[]
  priorityProjectIds: ID[]
  mainOutcomes: string[]
  availableMinutesPerWeek: number
  updatedAt: string
}

export interface Settings {
  /** Показывать расширенные инструменты менеджера задач (фильтры, представления, шаблоны). */
  showAdvancedTaskTools?: boolean
  /** Legacy rename map; still applied when taskStatuses is absent. */
  taskStatusLabels?: Partial<Record<string, string>>
  taskPriorityLabels?: Partial<Record<string, string>>
  /** Full status catalog (built-in + custom). When set, drives pickers and Kanban. */
  taskStatuses?: StatusDefinition[]
  /** Full priority catalog (built-in + custom). */
  taskPriorities?: PriorityDefinition[]
  notificationsEnabled?: boolean
  /** User-managed finance currency and category catalogs. */
  financeCurrencies?: FinanceCurrency[]
  financeDefaultCurrency?: FinanceCurrency
  financeIncomeCategories?: string[]
  financeExpenseCategories?: string[]
  /** In-app and browser notification categories; absent keys default to enabled. */
  reminderPreferences?: ReminderPreferences
  /** Bounded day-scoped keys for suggestion notifications already delivered. */
  deliveredReminderKeys?: string[]
  pomodoro?: PomodoroSettings
  /** Calendar planner snap interval in minutes. */
  calendarSnapMinutes?: 15 | 30 | 60
  /** Calendar planner zoom in pixels per hour. */
  calendarPixelsPerHour?: number
  /** Whether the calendar planner fits its visible time range to the viewport. */
  calendarFitToWindow?: boolean
  /** First visible hour in the calendar time grid (0–23). */
  calendarStartHour?: number
  /** Last visible hour in the calendar time grid (1–24). */
  calendarEndHour?: number
  /** Last selected calendar view; defaults to week for existing profiles. */
  calendarView?: CalendarViewMode
  /** Number of days shown by the custom multi-day calendar view (2–10). */
  calendarDayCount?: number
  /** Calendar task event colors; missing values retain the priority-based default. */
  calendarEventColorMode?: CalendarEventColorMode
  /** Calendar visibility filters are persisted with the user's other planner preferences. */
  calendarShowDue?: boolean
  calendarShowScheduled?: boolean
  calendarShowWeekends?: boolean
  calendarShowTimeEntries?: boolean
  /** Last selected calendar filters; blank values mean no filter. */
  calendarFilterProjectId?: string
  calendarFilterDirectionId?: string
  calendarFilterStatusId?: string
  calendarFilterTag?: string
  calendarFilterPriorityId?: string
  initialized: boolean
  theme: ThemeMode
  accent: string
  displayName: string
  weekStartsOn: 0 | 1
  widgetOrder: string[]
  hiddenWidgets: string[]
  /** Live per-widget grid span classes, e.g. { week: "md:col-span-2" }. */
  widgetSpans?: Record<string, string>
  /** Saved dashboard layout presets. Active arrangement is always widgetOrder/hiddenWidgets. */
  dashboardLayouts?: DashboardLayout[]
  /** Currently applied layout id (or undefined for ad-hoc arrangement). */
  activeLayoutId?: string
  /** Optional modules; missing key = enabled. Disabling never deletes data (§17). */
  enabledModules?: Partial<Record<NexoraModuleId, boolean>>
  /** Catalog of wellbeing scales for the journal (§5.1). */
  wellbeingMetrics?: WellbeingMetricDefinition[]
  /** Overrides for «Чем заняться?» scoring weights (§10 / §17). */
  nextActionWeights?: Partial<Record<string, number>>
  /** Optional subset of task fields for CSV export; empty/undefined = full set. */
  taskCsvExportFields?: string[]
  /** Optional WIP limits per Kanban column id (status/priority/project). 0 or missing = unlimited. */
  kanbanWipLimits?: Record<string, number>
  /** Saved weekly focus records; missing entries leave the week in suggestion mode. */
  weeklyPlans?: WeeklyPlanningPreferences[]
  /** Whether automatic local backups are enabled. Missing means enabled for existing profiles. */
  automaticBackupsEnabled?: boolean
  /** Interval between automatic backups. */
  automaticBackupInterval?: "daily" | "weekly" | "monthly"
  /** Maximum number of local backup snapshots to retain (1–20). */
  automaticBackupRetention?: number
  /** Date/time of the last successful automatic or manual backup. */
  lastSuccessfulBackupAt?: string
}

export interface Persisted {
  /** Schema version of the persisted profile. Missing/undefined is treated as 0. */
  schemaVersion?: number
  directions: Direction[]
  projects: Project[]
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  entries: DailyEntry[]
  goals: Goal[]
  /** Reading list / literature library (§15.4). */
  literature: ReadingItem[]
  sessions: TimeSession[]
  activeTimer: ActiveTimer | null
  settings: Settings
  automationRules?: TaskAutomationRule[]
  automationRuns?: TaskAutomationRun[]
  /** Financial transactions are optional for backwards-compatible imports. */
  transactions?: FinanceTransaction[]
}
