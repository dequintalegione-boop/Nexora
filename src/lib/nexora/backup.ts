import { CURRENT_SCHEMA_VERSION, migratePersistedData } from "./migrate.ts"
import type { Persisted, Settings, Task } from "./types"
import type { PersistedUIState, SavedTaskView, TaskTableColumn, TimelineNote } from "./ui-store"
import type { TaskTemplate } from "./task-templates"
import type { KanbanGroupBy } from "./kanban"

export const NEXORA_BACKUP_FORMAT = "nexora-backup"
export const NEXORA_BACKUP_FORMAT_VERSION = 2
export const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024

export type BackupUIState = Partial<PersistedUIState>

export type NexoraBackup = {
  format: typeof NEXORA_BACKUP_FORMAT
  formatVersion: number
  schemaVersion: number
  exportedAt: string
  data: Persisted
  ui: BackupUIState
}

export type ParsedNexoraBackup = {
  data: Persisted
  ui?: BackupUIState
  exportedAt?: string
  isLegacy: boolean
  warnings: string[]
}

const COLLECTION_KEYS = [
  "directions",
  "projects",
  "tasks",
  "habits",
  "habitLogs",
  "entries",
  "goals",
  "sessions",
  "transactions",
  "literature",
  "automationRules",
  "automationRuns",
] as const

const TABLE_COLUMNS: TaskTableColumn[] = [
  "title",
  "status",
  "priority",
  "dueDate",
  "scheduledDate",
  "projects",
  "tags",
  "estimate",
  "actual",
  "updatedAt",
]

const GROUP_BY_VALUES: KanbanGroupBy[] = ["status", "priority", "project"]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function fail(message: string): never {
  throw new Error(message)
}

function readCollection(
  data: Record<string, unknown>,
  key: (typeof COLLECTION_KEYS)[number],
  warnings: string[],
): Record<string, unknown>[] {
  const value = data[key]
  if (value === undefined) {
    warnings.push("В файле отсутствует коллекция «" + key + "»; при восстановлении она будет пустой.")
    return []
  }
  if (!Array.isArray(value)) fail("Поле «" + key + "» должно быть массивом.")
  if (!value.every(isRecord)) fail("Коллекция «" + key + "» содержит некорректную запись.")
  return value
}

function assertUniqueIds(
  records: Record<string, unknown>[],
  collectionName: string,
): void {
  const ids = new Set<string>()
  for (const record of records) {
    if (typeof record.id !== "string" || !record.id.trim()) {
      fail("В коллекции «" + collectionName + "» найдена запись без корректного id.")
    }
    if (ids.has(record.id)) {
      fail("В коллекции «" + collectionName + "» повторяется id «" + record.id + "». Импорт отменён.")
    }
    ids.add(record.id)
  }
}

function validateFinanceRecords(records: Record<string, unknown>[]): void {
  for (const transaction of records) {
    if (transaction.kind !== "income" && transaction.kind !== "expense") {
      fail("У финансовой операции должен быть тип «доход» или «расход».")
    }
    if (typeof transaction.amount !== "number" || !Number.isFinite(transaction.amount) || transaction.amount <= 0) {
      fail("Сумма финансовой операции должна быть положительным числом.")
    }
    if (transaction.currency !== "RUB" && transaction.currency !== "EUR" && transaction.currency !== "USD") {
      fail("У финансовой операции указана неизвестная валюта.")
    }
    if (typeof transaction.category !== "string" || !transaction.category.trim()) {
      fail("У финансовой операции должна быть указана категория.")
    }
    if (typeof transaction.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(transaction.date)) {
      fail("Дата финансовой операции должна иметь формат YYYY-MM-DD.")
    }
    for (const field of ["projectId", "directionId", "description"]) {
      if (transaction[field] !== undefined && typeof transaction[field] !== "string") {
        fail("Поле «" + field + "» финансовой операции должно быть строкой.")
      }
    }
  }
}
function validateTaskRecords(records: Record<string, unknown>[]): void {
  for (const task of records) {
    if (typeof task.title !== "string") {
      fail("У одной из задач отсутствует название.")
    }
    if (typeof task.status !== "string" || typeof task.priority !== "string") {
      fail("У задачи «" + task.title + "» некорректные статус или приоритет.")
    }
    for (const field of ["dependsOn", "projectIds", "tags", "contexts", "skippedOccurrences"]) {
      const value = task[field]
      if (value !== undefined && (!Array.isArray(value) || !value.every((item) => typeof item === "string"))) {
        fail("Поле «" + field + "» задачи «" + task.title + "» должно быть массивом строк.")
      }
    }
    for (const field of ["reminders", "links", "history"]) {
      const value = task[field]
      if (value !== undefined && !Array.isArray(value)) {
        fail("Поле «" + field + "» задачи «" + task.title + "» должно быть массивом.")
      }
    }

    const recurrence = task.recurrenceRule
    if (recurrence !== undefined) {
      if (!isRecord(recurrence)) fail("Правило повторения задачи «" + task.title + "» имеет неверный формат.")
      if (
        recurrence.frequency !== "daily" &&
        recurrence.frequency !== "weekly" &&
        recurrence.frequency !== "monthly" &&
        recurrence.frequency !== "yearly"
      ) {
        fail("В правиле повторения задачи «" + task.title + "» указана неизвестная частота.")
      }
      if (!Number.isInteger(recurrence.interval) || (recurrence.interval as number) < 1) {
        fail("Интервал повторения задачи «" + task.title + "» должен быть положительным целым числом.")
      }
      if (recurrence.count !== undefined && (!Number.isInteger(recurrence.count) || (recurrence.count as number) < 1)) {
        fail("COUNT в правиле повторения задачи «" + task.title + "» должен быть положительным целым числом.")
      }
      if (recurrence.until !== undefined && (typeof recurrence.until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(recurrence.until))) {
        fail("UNTIL в правиле повторения задачи «" + task.title + "» должен иметь формат YYYY-MM-DD.")
      }
      for (const field of ["weekdays", "byMonthDay", "byMonth", "bySetPos"]) {
        const value = recurrence[field]
        if (value !== undefined && (!Array.isArray(value) || !value.every((item) => Number.isInteger(item)))) {
          fail("Поле «" + field + "» правила повторения задачи «" + task.title + "» должно быть массивом целых чисел.")
        }
      }
      if (recurrence.weekdays !== undefined && !(recurrence.weekdays as number[]).every((day) => day >= 0 && day <= 6)) {
        fail("Дни недели в правиле повторения задачи «" + task.title + "» должны быть от 0 до 6.")
      }
      if (recurrence.byMonth !== undefined && !(recurrence.byMonth as number[]).every((month) => month >= 1 && month <= 12)) {
        fail("BYMONTH в правиле повторения задачи «" + task.title + "» должен содержать месяцы от 1 до 12.")
      }
      if (recurrence.byMonthDay !== undefined && !(recurrence.byMonthDay as number[]).every((day) => day !== 0 && Math.abs(day) <= 31)) {
        fail("BYMONTHDAY в правиле повторения задачи «" + task.title + "» должен содержать дни от -31 до -1 или от 1 до 31.")
      }
      if (recurrence.bySetPos !== undefined && !(recurrence.bySetPos as number[]).every((position) => position !== 0 && Math.abs(position) <= 366)) {
        fail("BYSETPOS в правиле повторения задачи «" + task.title + "» должен содержать позиции от -366 до -1 или от 1 до 366.")
      }
      if (recurrence.byDay !== undefined) {
        if (!Array.isArray(recurrence.byDay) || !recurrence.byDay.every((item) =>
          isRecord(item) &&
          Number.isInteger(item.weekday) &&
          (item.weekday as number) >= 0 &&
          (item.weekday as number) <= 6 &&
          (item.ordinal === undefined ||
            (Number.isInteger(item.ordinal) &&
              (item.ordinal as number) !== 0 &&
              Math.abs(item.ordinal as number) <= 5))
        )) {
          fail("BYDAY в правиле повторения задачи «" + task.title + "» заполнен некорректно.")
        }
      }
      if ((recurrence.bySetPos as number[] | undefined)?.length) {
        const hasBySelector = Boolean(
          (recurrence.byDay as unknown[] | undefined)?.length ||
          (recurrence.frequency === "weekly" && (recurrence.weekdays as number[] | undefined)?.length) ||
          (recurrence.byMonthDay as number[] | undefined)?.length ||
          (recurrence.byMonth as number[] | undefined)?.length
        )
        if (!hasBySelector) fail("BYSETPOS должен использоваться вместе с другим селектором BY.")
      }
      if (recurrence.weekStart !== undefined &&
        (!Number.isInteger(recurrence.weekStart) || (recurrence.weekStart as number) < 0 || (recurrence.weekStart as number) > 6)) {
        fail("WKST в правиле повторения задачи «" + task.title + "» должен быть от 0 до 6.")
      }
      if (recurrence.excludeDates !== undefined && (
        !Array.isArray(recurrence.excludeDates) ||
        !recurrence.excludeDates.every((date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date))
      )) {
        fail("EXDATE в правиле повторения задачи «" + task.title + "» должен быть массивом дат YYYY-MM-DD.")
      }
    }
  }
}

function validateSettings(value: unknown): Settings {
  if (!isRecord(value)) fail("В резервной копии отсутствуют настройки Nexora.")
  const radar = value.activityRadar
  if (radar !== undefined && (
    !isRecord(radar) ||
    (radar.mode !== "time" && radar.mode !== "tasks") ||
    (radar.period !== 7 && radar.period !== 30 && radar.period !== 90) ||
    !Array.isArray(radar.hiddenIds) || !radar.hiddenIds.every((id) => typeof id === "string")
  )) fail("Проверьте настройки баланса активности в копии.")
  const focus = value.dailyFocus
  const validDay = (date: string) => Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
  if (focus !== undefined && (!isRecord(focus) || typeof focus.date !== "string" || !validDay(focus.date) ||
    (focus.taskId !== undefined && typeof focus.taskId !== "string") ||
    (focus.minutes !== undefined && (typeof focus.minutes !== "number" || !Number.isInteger(focus.minutes) || focus.minutes < 0 || focus.minutes > 1440)))) {
    fail("Проверьте фокус дня и доступное время в копии.")
  }
  if (value.theme !== "light" && value.theme !== "dark" && value.theme !== "system") {
    fail("В резервной копии указана неизвестная тема оформления.")
  }
  if (typeof value.accent !== "string" || typeof value.displayName !== "string") {
    fail("Настройки содержат некорректное имя пользователя или акцентный цвет.")
  }
  if (value.weekStartsOn !== 0 && value.weekStartsOn !== 1) {
    fail("Настройка первого дня недели должна быть 0 или 1.")
  }
  if (value.calendarView !== undefined && !["year", "month", "week", "days", "day", "list", "agenda"].includes(String(value.calendarView))) {
    fail("Настройка представления календаря содержит неизвестный режим.")
  }
  for (const field of ["calendarShowDue", "calendarShowScheduled", "calendarShowWeekends", "calendarShowTimeEntries"]) {
    if (value[field] !== undefined && typeof value[field] !== "boolean") {
      fail("Фильтры видимости календаря должны содержать логические значения.")
    }
  }
  if (value.calendarDayCount !== undefined && (
    !Number.isInteger(value.calendarDayCount) ||
    (value.calendarDayCount as number) < 2 ||
    (value.calendarDayCount as number) > 10
  )) {
    fail("Количество дней в многодневном календаре должно быть от 2 до 10.")
  }
  if (value.calendarStartHour !== undefined && (
    typeof value.calendarStartHour !== "number" ||
    !Number.isInteger(value.calendarStartHour) ||
    value.calendarStartHour < 0 ||
    value.calendarStartHour > 23
  )) {
    fail("Начальный час календаря должен быть целым числом от 0 до 23.")
  }
  if (value.calendarEndHour !== undefined && (
    typeof value.calendarEndHour !== "number" ||
    !Number.isInteger(value.calendarEndHour) ||
    value.calendarEndHour < 1 ||
    value.calendarEndHour > 24
  )) {
    fail("Конечный час календаря должен быть целым числом от 1 до 24.")
  }
  const calendarStartHour = (value.calendarStartHour ?? 6) as number
  const calendarEndHour = (value.calendarEndHour ?? 22) as number
  if (calendarEndHour <= calendarStartHour) {
    fail("Конечный час календаря должен быть позже начального.")
  }
  if (!Array.isArray(value.widgetOrder) || !value.widgetOrder.every((item) => typeof item === "string")) {
    fail("Порядок виджетов в настройках имеет неверный формат.")
  }
  if (!Array.isArray(value.hiddenWidgets) || !value.hiddenWidgets.every((item) => typeof item === "string")) {
    fail("Список скрытых виджетов в настройках имеет неверный формат.")
  }
  if (value.taskStatuses !== undefined && !Array.isArray(value.taskStatuses)) {
    fail("Каталог статусов задач имеет неверный формат.")
  }
  if (value.taskPriorities !== undefined && !Array.isArray(value.taskPriorities)) {
    fail("Каталог приоритетов задач имеет неверный формат.")
  }
  return value as unknown as Settings
}

function parseUIState(value: unknown): BackupUIState | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) fail("Настройки представлений в резервной копии имеют неверный формат.")

  const result: BackupUIState = {}

  if (value.savedTaskViews !== undefined) {
    if (!Array.isArray(value.savedTaskViews) || !value.savedTaskViews.every(isRecord)) {
      fail("Сохранённые представления задач имеют неверный формат.")
    }
    const views = value.savedTaskViews as Record<string, unknown>[]
    assertUniqueIds(views, "savedTaskViews")
    for (const view of views) {
      if (
        typeof view.name !== "string" ||
        (view.layout !== "list" && view.layout !== "table" && view.layout !== "kanban")
      ) {
        fail("Одно из сохранённых представлений задач заполнено некорректно.")
      }
    }
    result.savedTaskViews = views as unknown as SavedTaskView[]
  }

  if (value.taskTableColumns !== undefined) {
    if (
      !Array.isArray(value.taskTableColumns) ||
      !value.taskTableColumns.every((column) => typeof column === "string" && TABLE_COLUMNS.includes(column as TaskTableColumn)) ||
      !value.taskTableColumns.includes("title")
    ) {
      fail("Настройка колонок таблицы должна содержать обязательную колонку «Задача».")
    }
    result.taskTableColumns = value.taskTableColumns as TaskTableColumn[]
  }

  if (value.kanbanGroupBy !== undefined) {
    if (typeof value.kanbanGroupBy !== "string" || !GROUP_BY_VALUES.includes(value.kanbanGroupBy as KanbanGroupBy)) {
      fail("Неизвестный способ группировки Kanban.")
    }
    result.kanbanGroupBy = value.kanbanGroupBy as KanbanGroupBy
  }

  if (value.taskTemplates !== undefined) {
    if (!Array.isArray(value.taskTemplates) || !value.taskTemplates.every(isRecord)) {
      fail("Шаблоны задач имеют неверный формат.")
    }
    const templates = value.taskTemplates as Record<string, unknown>[]
    assertUniqueIds(templates, "taskTemplates")
    for (const template of templates) {
      if (
        typeof template.name !== "string" ||
        !template.name.trim() ||
        typeof template.title !== "string" ||
        !template.title.trim() ||
        typeof template.priority !== "string"
      ) {
        fail("Один из шаблонов задач заполнен некорректно.")
      }
    }
    result.taskTemplates = templates as unknown as TaskTemplate[]
  }

  if (value.timelineNotes !== undefined) {
    if (!Array.isArray(value.timelineNotes) || !value.timelineNotes.every(isRecord)) {
      fail("Заметки временной шкалы имеют неверный формат.")
    }
    const notes = value.timelineNotes as Record<string, unknown>[]
    assertUniqueIds(notes, "timelineNotes")
    if (!notes.every((note) => typeof note.at === "string" && typeof note.title === "string" &&
      (note.detail === undefined || typeof note.detail === "string"))) {
      fail("Одна из заметок временной шкалы заполнена некорректно.")
    }
    result.timelineNotes = notes as unknown as TimelineNote[]
  }

  if (value.sidebarCollapsed !== undefined) {
    if (typeof value.sidebarCollapsed !== "boolean") fail("Настройка бокового меню имеет неверный формат.")
    result.sidebarCollapsed = value.sidebarCollapsed
  }

  return result
}

export function createNexoraBackup(
  data: Persisted,
  ui: BackupUIState = {},
  exportedAt = new Date().toISOString(),
): NexoraBackup {
  const persistedData: Persisted = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    directions: data.directions,
    projects: data.projects,
    tasks: data.tasks,
    habits: data.habits,
    habitLogs: data.habitLogs,
    entries: data.entries,
    goals: data.goals,
    literature: data.literature ?? [],
    sessions: data.sessions,
    transactions: data.transactions ?? [],
    activeTimer: data.activeTimer ?? null,
    settings: data.settings,
    automationRules: data.automationRules ?? [],
    automationRuns: data.automationRuns ?? [],
  }

  return {
    format: NEXORA_BACKUP_FORMAT,
    formatVersion: NEXORA_BACKUP_FORMAT_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt,
    data: persistedData,
    ui: {
      savedTaskViews: ui.savedTaskViews ?? [],
      taskTableColumns: ui.taskTableColumns ?? ["title", "status", "priority", "dueDate", "projects"],
      kanbanGroupBy: ui.kanbanGroupBy ?? "status",
      taskTemplates: ui.taskTemplates ?? [],
      timelineNotes: ui.timelineNotes ?? [],
      sidebarCollapsed: ui.sidebarCollapsed ?? false,
    },
  }
}

export function serializeNexoraBackup(backup: NexoraBackup): string {
  return JSON.stringify(backup, null, 2)
}

export function parseNexoraBackup(text: string): ParsedNexoraBackup {
  if (!text.trim()) fail("Файл резервной копии пуст.")
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_FILE_BYTES) {
    fail("Файл резервной копии слишком большой (максимум 25 МБ).")
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    fail("Не удалось прочитать JSON. Проверьте, что выбран файл резервной копии Nexora.")
  }
  if (!isRecord(parsed)) fail("Корень резервной копии должен быть JSON-объектом.")

  const isEnvelope = parsed.format === NEXORA_BACKUP_FORMAT
  if (parsed.format !== undefined && !isEnvelope) {
    fail("Формат файла не распознан как резервная копия Nexora.")
  }

  const rawData: unknown = isEnvelope ? parsed.data : parsed
  if (!isRecord(rawData)) fail("В резервной копии отсутствует блок данных.")

  if (isEnvelope) {
    if (!Number.isInteger(parsed.formatVersion) || (parsed.formatVersion as number) < 1) {
      fail("Версия формата резервной копии не распознана.")
    }
    if ((parsed.formatVersion as number) > NEXORA_BACKUP_FORMAT_VERSION) {
      fail("Резервная копия создана более новой версией Nexora. Обновите приложение перед восстановлением.")
    }
  }

  const rawSchemaVersion =
    rawData.schemaVersion ??
    parsed.schemaVersion ??
    (!isEnvelope ? parsed.schema : undefined) ??
    0

  if (typeof rawSchemaVersion !== "number" || !Number.isInteger(rawSchemaVersion) || rawSchemaVersion < 0) {
    fail("Версия схемы данных в резервной копии некорректна.")
  }
  if (rawSchemaVersion > CURRENT_SCHEMA_VERSION) {
    fail("Резервная копия использует более новую схему данных. Обновите Nexora перед восстановлением.")
  }

  const warnings: string[] = []
  const collections = Object.fromEntries(
    COLLECTION_KEYS.map((key) => [key, readCollection(rawData, key, warnings)]),
  ) as Record<(typeof COLLECTION_KEYS)[number], Record<string, unknown>[]>

  for (const key of COLLECTION_KEYS) {
    assertUniqueIds(collections[key], key)
  }
  validateTaskRecords(collections.tasks)
  validateFinanceRecords(collections.transactions)

  const settings = validateSettings(rawData.settings)
  if (rawData.activeTimer !== undefined && rawData.activeTimer !== null && !isRecord(rawData.activeTimer)) {
    fail("Активный таймер в резервной копии имеет неверный формат.")
  }

  const dataToMigrate: Persisted = {
    schemaVersion: rawSchemaVersion,
    directions: collections.directions as unknown as Persisted["directions"],
    projects: collections.projects as unknown as Persisted["projects"],
    tasks: collections.tasks as unknown as Task[],
    habits: collections.habits as unknown as Persisted["habits"],
    habitLogs: collections.habitLogs as unknown as Persisted["habitLogs"],
    entries: collections.entries as unknown as Persisted["entries"],
    goals: collections.goals as unknown as Persisted["goals"],
    literature: collections.literature as unknown as Persisted["literature"],
    sessions: collections.sessions as unknown as Persisted["sessions"],
    transactions: collections.transactions as unknown as NonNullable<Persisted["transactions"]>,
    activeTimer: (rawData.activeTimer ?? null) as Persisted["activeTimer"],
    settings,
    automationRules: collections.automationRules as unknown as Persisted["automationRules"],
    automationRuns: collections.automationRuns as unknown as Persisted["automationRuns"],
  }

  const migrated = migratePersistedData(dataToMigrate)
  if (migrated.migrated) {
    warnings.push("Данные обновлены до текущей версии схемы Nexora (" + CURRENT_SCHEMA_VERSION + ").")
  }

  const ui = isEnvelope ? parseUIState(parsed.ui) : undefined
  if (isEnvelope && (ui?.timelineNotes === undefined || ui.sidebarCollapsed === undefined)) {
    warnings.push("В копии нет части настроек интерфейса или заметок временной шкалы. Отсутствующие данные останутся текущими.")
  }
  if (!isEnvelope) {
    warnings.push("Обнаружен старый формат JSON-бэкапа. Сохранены данные и настройки приложения; локальные представления и шаблоны, которых нет в старом файле, останутся текущими.")
  }

  return {
    data: migrated.data,
    ui,
    exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : undefined,
    isLegacy: !isEnvelope,
    warnings,
  }
}
