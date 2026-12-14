import test from "node:test"
import assert from "node:assert/strict"
import { CURRENT_SCHEMA_VERSION } from "./migrate.ts"
import {
  createNexoraBackup,
  NEXORA_BACKUP_FORMAT_VERSION,
  parseNexoraBackup,
  serializeNexoraBackup,
} from "./backup.ts"
import type { Persisted } from "./types.ts"
import type { BackupUIState } from "./backup.ts"

const sampleData: Persisted = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  directions: [
    { id: "direction-1", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", title: "Работа", color: "accent", order: 0 },
  ],
  projects: [
    {
      id: "project-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Nexora",
      description: "Разработка",
      status: "active",
      priority: "high",
      directionId: "direction-1",
      startDate: "2026-01-02",
      dueDate: "2026-03-01",
      progress: 45,
      nextStep: "Подготовить релиз",
      notes: "Основной продукт",
      tags: ["разработка"],
      stages: [
        { id: "stage-1", title: "Alpha", completed: true, dueDate: "2026-02-01", completedAt: "2026-01-30T12:00:00.000Z" },
        { id: "stage-2", title: "Beta", completed: false, dueDate: "2026-02-20" },
      ],
      parentProjectId: "project-root",
      history: [
        { at: "2026-01-01T00:00:00.000Z", change: "Проект создан" },
        { at: "2026-01-02T00:00:00.000Z", change: "Изменено: этапы, дедлайн" },
      ],
    },
    {
      id: "project-root",
      createdAt: "2025-12-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Основной продукт",
      status: "active",
      priority: "high",
      history: [{ at: "2025-12-01T00:00:00.000Z", change: "Проект создан" }],
    },
  ],
  tasks: [
    {
      id: "task-1",
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-02T10:00:00.000Z",
      title: "Проверить перенос данных",
      description: "Сохранить все поля задачи",
      status: "in_progress",
      priority: "critical",
      dueDate: "2026-02-01",
      scheduledDate: "2026-01-31",
      startAt: "2026-01-31T09:00:00.000Z",
      endAt: "2026-01-31T10:30:00.000Z",
      timezone: "Europe/Amsterdam",
      calendarColor: "#c026d3",
      projectId: "project-1",
      projectIds: ["project-1"],
      directionId: "direction-1",
      parentId: "parent-1",
      dependsOn: ["dependency-1"],
      estimatedMinutes: 90,
      actualMinutes: 35,
      recurrenceRule: { frequency: "monthly", interval: 2, byDay: [{ weekday: 1, ordinal: 1 }, { weekday: 5, ordinal: -1 }], byMonthDay: [1, -1], byMonth: [1, 6], bySetPos: [-1, 1], weekStart: 1, excludeDates: ["2026-03-17"], count: 8, until: "2026-06-01" },
      reminders: [{ id: "reminder-1", minutesBefore: 30, enabled: true, anchor: "due" }],
      links: [{ id: "link-1", title: "Документ", url: "https://example.com/doc" }],
      tags: ["данные"],
      contexts: ["компьютер"],
      history: [{ at: "2026-01-02T10:00:00.000Z", change: "Обновлено" }],
      skippedOccurrences: ["2026-01-17"],
      archived: true,
      archivedAt: "2026-01-20T10:00:00.000Z",
    },
  ],
  habits: [
    { id: "habit-1", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", title: "Чтение", measurementType: "number", unit: "страниц", targetValue: 20, schedule: { days: [1, 2, 3, 4, 5] }, active: true },
  ],
  habitLogs: [
    { id: "habit-log-1", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z", habitId: "habit-1", date: "2026-01-02", value: 12 },
  ],
  entries: [
    { id: "entry-1", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z", date: "2026-01-02", mood: 8, energy: 7, notes: "Заметка", reflection: { gratitude: "Семья" } },
  ],
  goals: [
    {
      id: "goal-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Запуск",
      horizon: "yearly",
      status: "completed",
      progress: 50,
      projectIds: ["project-1"],
      directionId: "direction-1",
      actualResult: "Вышла тестовая версия",
      outcome: "partial",
      history: [
        { at: "2026-01-01T00:00:00.000Z", change: "Цель создана" },
        { at: "2026-01-02T00:00:00.000Z", change: "Изменено: прогресс, контрольные точки" },
      ],
      measurementType: "quantitative",
      targetValue: 20,
      currentValue: 10,
      unit: "задач",
      milestones: [
        { id: "goal-stage-1", title: "Прототип", completed: true, dueDate: "2026-01-15", completedAt: "2026-01-14T18:00:00.000Z" },
        { id: "goal-stage-2", title: "Публичная версия", completed: false, dueDate: "2026-03-01" },
      ],
    },
  ],
  literature: [
    {
      id: "reading-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      title: "Программирование TypeScript",
      author: "Автор",
      status: "reading",
      rating: 5,
      notes: "Конспект первой главы",
      notesUrl: "https://example.com/notes",
      startedAt: "2026-01-02",
      tags: ["разработка"],
      directionId: "direction-1",
    },
  ],
  sessions: [
    { id: "session-1", createdAt: "2026-01-02T10:00:00.000Z", updatedAt: "2026-01-02T10:00:00.000Z", kind: "focus", startedAt: "2026-01-02T09:00:00.000Z", endedAt: "2026-01-02T10:00:00.000Z", taskId: "task-1", durationMinutes: 60 },
  ],
  transactions: [
    { id: "transaction-1", kind: "income", amount: 1250, currency: "EUR", category: "Услуги", date: "2026-01-02", projectId: "project-1", directionId: "direction-1", description: "Оплата проекта", createdAt: "2026-01-02T12:00:00.000Z", updatedAt: "2026-01-02T12:00:00.000Z" },
    { id: "transaction-2", kind: "expense", amount: 180, currency: "EUR", category: "Материалы", date: "2026-01-03", projectId: "project-1", directionId: "direction-1", createdAt: "2026-01-03T12:00:00.000Z", updatedAt: "2026-01-03T12:00:00.000Z" },
  ],
  activeTimer: { kind: "focus", startedAt: "2026-01-02T10:00:00.000Z", sessionStartedAt: "2026-01-02T09:30:00.000Z", taskId: "task-1", accumulatedMs: 1800000 },
  settings: {
    initialized: true,
    theme: "dark",
    accent: "#3ddc97",
    displayName: "Nexora user",
    weekStartsOn: 1,
    calendarView: "days",
    calendarDayCount: 5,
    calendarStartHour: 7,
    calendarEndHour: 21,
    widgetOrder: ["tasks", "habits"],
    hiddenWidgets: ["goals"],
    notificationsEnabled: true,
    reminderPreferences: {
      task_due: true,
      task_overdue: false,
      habit_today: true,
      journal_empty: true,
      weekly_review: false,
      goal_review: true,
      project_stale: false,
    },
    deliveredReminderKeys: ["2026-11-28:habit:habit-1"],
    pomodoro: { focusMinutes: 30, shortBreakMinutes: 7, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, autoStartNext: true },
    taskStatuses: [{ id: "custom_review", label: "На проверке", category: "open", order: 6, builtin: false }],
    taskPriorities: [{ id: "custom_urgent", label: "Срочно", order: 5, builtin: false }],
    weeklyPlans: [{
      weekStartDate: "2026-11-23",
      focusDirectionIds: ["direction-1"],
      priorityProjectIds: ["project-1"],
      mainOutcomes: ["Выпустить тестовую версию", "Подготовить документацию"],
      availableMinutesPerWeek: 1080,
      updatedAt: "2026-11-23T08:00:00.000Z",
    }],
  },
  automationRules: [],
  automationRuns: [],
}

const sampleUI: BackupUIState = {
  sidebarCollapsed: true,
  timelineNotes: [
    { id: "note-1", at: "2026-01-02T10:00:00.000Z", title: "Заметка о релизе", detail: "Проверка восстановления" },
  ],
  savedTaskViews: [
    {
      id: "view-1",
      name: "На этой неделе",
      filter: "all",
      priorityFilter: "all",
      projectFilter: "all",
      sortBy: "due",
      quickFilter: "week",
      search: "",
      layout: "table",
      columns: ["title", "status", "dueDate"],
      kanbanGroupBy: "status",
    },
  ],
  taskTableColumns: ["title", "status", "priority", "dueDate", "scheduledDate"],
  kanbanGroupBy: "project",
  taskTemplates: [
    {
      id: "template-1",
      name: "Новая функция",
      title: "Реализовать функцию",
      priority: "high",
      estimatedMinutes: 120,
      projectIds: ["project-1"],
      recurrenceRule: { frequency: "weekly", interval: 1, weekdays: [1] },
      tags: ["разработка"],
      contexts: ["компьютер"],
      links: [{ id: "template-link-1", title: "ТЗ", url: "https://example.com/spec" }],
    },
  ],
}

test("versioned JSON backup round-trips all profile collections and task UI preferences", () => {
  const backup = createNexoraBackup(sampleData, sampleUI, "2026-11-27T12:00:00.000Z")
  const parsed = parseNexoraBackup(serializeNexoraBackup(backup))

  assert.equal(parsed.isLegacy, false)
  assert.equal(parsed.exportedAt, "2026-11-27T12:00:00.000Z")
  assert.deepEqual(parsed.data, sampleData)
  assert.deepEqual(parsed.ui, sampleUI)
  assert.deepEqual(parsed.warnings, [])
})

test("imports the previous flat JSON backup format", () => {
  const legacy = {
    schema: CURRENT_SCHEMA_VERSION,
    exportedAt: "2026-11-26T12:00:00.000Z",
    ...sampleData,
  } as Record<string, unknown>
  delete legacy.schemaVersion

  const parsed = parseNexoraBackup(JSON.stringify(legacy))
  assert.equal(parsed.isLegacy, true)
  assert.equal(parsed.data.schemaVersion, CURRENT_SCHEMA_VERSION)
  assert.deepEqual(parsed.data.tasks, sampleData.tasks)
  assert.equal(parsed.ui, undefined)
  assert.ok(parsed.warnings.some((warning) => warning.includes("старый формат")))
})

test("rejects malformed JSON and unsupported future schema versions", () => {
  assert.throws(() => parseNexoraBackup("{not-json"), /не удалось прочитать JSON/i)
  const future = createNexoraBackup(sampleData, sampleUI)
  future.schemaVersion = CURRENT_SCHEMA_VERSION + 1
  future.data.schemaVersion = CURRENT_SCHEMA_VERSION + 1
  assert.throws(() => parseNexoraBackup(JSON.stringify(future)), /более новую схему/i)
})

test("rejects duplicate entity ids and malformed task fields before restore", () => {
  const duplicate = createNexoraBackup({
    ...sampleData,
    tasks: [sampleData.tasks[0], { ...sampleData.tasks[0], title: "Дубликат" }],
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(duplicate)), /повторяется id/i)

  const malformed = createNexoraBackup({
    ...sampleData,
    tasks: [{ ...sampleData.tasks[0], dependsOn: "not-an-array" } as unknown as Persisted["tasks"][number]],
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(malformed)), /должно быть массивом строк/i)

  const malformedRule = createNexoraBackup({
    ...sampleData,
    tasks: [{
      ...sampleData.tasks[0],
      recurrenceRule: {
        ...sampleData.tasks[0].recurrenceRule!,
        byMonthDay: [0],
      },
    }],
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(malformedRule)), /BYMONTHDAY/i)

  const malformedPosition = createNexoraBackup({
    ...sampleData,
    tasks: [{
      ...sampleData.tasks[0],
      recurrenceRule: {
        ...sampleData.tasks[0].recurrenceRule!,
        bySetPos: [0],
      },
    }],
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(malformedPosition)), /BYSETPOS/i)
})

test("rejects a future backup envelope version", () => {
  const backup = createNexoraBackup(sampleData, sampleUI) as unknown as Record<string, unknown>
  backup.formatVersion = NEXORA_BACKUP_FORMAT_VERSION + 1
  assert.throws(() => parseNexoraBackup(JSON.stringify(backup)), /более новой версией/i)
})


test("rejects malformed calendar preferences in a backup before restore", () => {
  const invalidView = createNexoraBackup({
    ...sampleData,
    settings: { ...sampleData.settings, calendarView: "unknown" as never },
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(invalidView)), /представления календаря/i)

  const invalidDayCount = createNexoraBackup({
    ...sampleData,
    settings: { ...sampleData.settings, calendarDayCount: 11 },
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(invalidDayCount)), /количество дней/i)

  const invalidStartHour = createNexoraBackup({
    ...sampleData,
    settings: { ...sampleData.settings, calendarStartHour: 24 },
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(invalidStartHour)), /начальный час календаря/i)

  const invalidHourRange = createNexoraBackup({
    ...sampleData,
    settings: { ...sampleData.settings, calendarStartHour: 20, calendarEndHour: 20 },
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(invalidHourRange)), /конечный час календаря/i)
})

test("round-trips persisted calendar visibility preferences", () => {
  const backup = createNexoraBackup({
    ...sampleData,
    settings: {
      ...sampleData.settings,
      calendarShowDue: false,
      calendarShowScheduled: true,
      calendarShowWeekends: false,
      calendarShowTimeEntries: false,
    },
  })
  const parsed = parseNexoraBackup(serializeNexoraBackup(backup))
  assert.equal(parsed.data.settings.calendarShowDue, false)
  assert.equal(parsed.data.settings.calendarShowScheduled, true)
  assert.equal(parsed.data.settings.calendarShowWeekends, false)
  assert.equal(parsed.data.settings.calendarShowTimeEntries, false)
})

test("rejects malformed persisted calendar visibility preferences in a backup", () => {
  const backup = createNexoraBackup({
    ...sampleData,
    settings: { ...sampleData.settings, calendarShowDue: "false" as never },
  })
  assert.throws(() => parseNexoraBackup(JSON.stringify(backup)), /фильтры видимости календаря/i)
})

test("imports v1 backups while preserving fields the old format did not export", () => {
  const backup = createNexoraBackup(sampleData, sampleUI)
  backup.formatVersion = 1
  delete backup.ui.timelineNotes
  delete backup.ui.sidebarCollapsed

  const parsed = parseNexoraBackup(serializeNexoraBackup(backup))
  assert.deepEqual(parsed.data, sampleData)
  assert.equal(parsed.ui?.timelineNotes, undefined)
  assert.equal(parsed.ui?.sidebarCollapsed, undefined)
  assert.ok(parsed.warnings.some((warning) => warning.includes("временной шкалы")))
})

test("keeps a task with an empty title as stored by the editor", () => {
  const task = { ...sampleData.tasks[0], title: "" }
  const parsed = parseNexoraBackup(serializeNexoraBackup(createNexoraBackup({ ...sampleData, tasks: [task] }, sampleUI)))
  assert.deepEqual(parsed.data.tasks, [task])
})

test("daily focus is optional and round trips with a bounded time budget", () => {
  const backup = createNexoraBackup(structuredClone(sampleData), sampleUI)
  const read = () => parseNexoraBackup(serializeNexoraBackup(backup)).data.settings.dailyFocus
  assert.equal(read(), undefined)
  const focus = { date: "2026-12-15", minutes: 0, taskId: sampleData.tasks[0].id }
  backup.data.settings.dailyFocus = focus
  assert.deepEqual(read(), focus)
  focus.minutes = 1441
  assert.throws(read, /фокус дня/)
  focus.minutes = 60
  focus.date = "2026-02-30"
  assert.throws(read, /фокус дня/)
})

test("radar preferences round trip and reject invalid modes, periods and hidden ids", () => {
  const backup = createNexoraBackup(structuredClone(sampleData), sampleUI)
  const read = () => parseNexoraBackup(serializeNexoraBackup(backup)).data.settings.activityRadar
  assert.equal(read(), undefined)
  const radar = { mode: "tasks", period: 90, hiddenIds: ["direction-1"] } as const
  backup.data.settings.activityRadar = { ...radar, hiddenIds: [...radar.hiddenIds] }
  assert.deepEqual(read(), radar)
  for (const patch of [{ mode: "xp" }, { period: 8 }, { hiddenIds: [null] }]) {
    const invalid = structuredClone(backup)
    Object.assign(invalid.data.settings.activityRadar!, patch)
    assert.throws(() => parseNexoraBackup(JSON.stringify(invalid)), /баланса активности/)
  }
})
