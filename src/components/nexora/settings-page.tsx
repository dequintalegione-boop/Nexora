import { useRef, useState } from "react"
import type { ChangeEvent } from "react"
import { DEFAULT_FINANCE_CURRENCIES, DEFAULT_FINANCE_EXPENSE_CATEGORIES, DEFAULT_FINANCE_INCOME_CATEGORIES, defaultSettings, useNexora } from "@/lib/nexora/store"
import { DEFAULT_TASK_TABLE_COLUMNS, useUI } from "@/lib/nexora/ui-store"
import { db } from "@/db"
import { CURRENT_SCHEMA_VERSION } from "@/lib/nexora/migrate"
import {
  createNexoraBackup,
  MAX_BACKUP_FILE_BYTES,
  parseNexoraBackup,
  serializeNexoraBackup,
} from "@/lib/nexora/backup"
import type { ParsedNexoraBackup } from "@/lib/nexora/backup"
import { MAX_TASK_CSV_FILE_BYTES, parseTasksCsv, serializeTasksCsv } from "@/lib/nexora/task-csv"
import type { TaskCsvConflictMode, TaskCsvImportResult } from "@/lib/nexora/task-csv"
import { serializeTasksIcs } from "@/lib/nexora/ics-export"
import type { ThemeMode, TaskStatus, Priority, Persisted, ReminderKind } from "@/lib/nexora/types"
import {
  getTaskStatusDefinitions,
  getTaskPriorityDefinitions,
  defaultTaskStatuses,
  defaultTaskPriorities,
  getFallbackStatusId,
  getFallbackPriorityId,
} from "@/lib/nexora/copy"
import type { StatusDefinition, PriorityDefinition } from "@/lib/nexora/types"
import { Button, Card, Input, Select } from "./ui"
import { AutomationSettingsCard } from "./automation-settings"
import { ModulesSettingsCard } from "./modules-settings"
import { WellbeingSettingsCard } from "./wellbeing-settings"
import { ProductivitySettingsCard } from "./productivity-settings"
import { CsvExportSettingsCard } from "./csv-export-settings"
import { KanbanWipSettingsCard } from "./kanban-wip-settings"
import { AutomaticBackupSettingsCard } from "./automatic-backup-settings"

const REMINDER_CATEGORY_OPTIONS: Array<{ id: ReminderKind; label: string; detail: string }> = [
  { id: "task_due", label: "Срок задачи сегодня", detail: "Задачи, срок которых наступает сегодня" },
  { id: "task_overdue", label: "Просроченные задачи", detail: "Незавершённые задачи с прошедшим сроком" },
  { id: "habit_today", label: "Привычки", detail: "Привычки, запланированные на сегодня" },
  { id: "journal_empty", label: "Ежедневник", detail: "Напоминание заполнить запись за день" },
  { id: "weekly_review", label: "Недельный обзор", detail: "Напоминание подвести итоги недели" },
  { id: "goal_review", label: "Цели", detail: "Активные цели с прошедшим сроком" },
  { id: "project_stale", label: "Неактивные проекты", detail: "Активные проекты без обновлений более 14 дней" },
]

function moveItem<T extends { order: number }>(items: T[], index: number, dir: -1 | 1): T[] {
  const next = index + dir
  if (next < 0 || next >= items.length) return items
  const copy = [...items]
  const tmp = copy[index]
  copy[index] = copy[next]
  copy[next] = tmp
  return copy.map((item, order) => ({ ...item, order }))
}

function downloadJsonBackup(backup: ReturnType<typeof createNexoraBackup>, prefix: string): void {
  const blob = new Blob([serializeNexoraBackup(backup)], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = prefix + "-" + new Date().toISOString().slice(0, 10) + ".json"
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadTasksCsv(csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "nexora-tasks-" + new Date().toISOString().slice(0, 10) + ".csv"
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadTasksIcs(ics: string): void {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "nexora-calendar-" + new Date().toISOString().slice(0, 10) + ".ics"
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}


function StatusCatalogEditor() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const tasks = useNexora((s) => s.tasks)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const statuses = getTaskStatusDefinitions(settings)
  const [newLabel, setNewLabel] = useState("")
  const [newCategory, setNewCategory] = useState<StatusDefinition["category"]>("open")

  const commit = (next: StatusDefinition[]) => {
    updateSettings({
      taskStatuses: next.map((s, order) => ({ ...s, order })),
      taskStatusLabels: Object.fromEntries(next.map((s) => [s.id, s.label])),
    })
  }

  const removeStatus = (id: string) => {
    const affected = tasks.filter((t) => t.status === id && !t.deletedAt)
    if (affected.length > 0) {
      const fallback = getFallbackStatusId(settings, id)
      for (const task of affected) {
        setTaskStatus(task.id, fallback as TaskStatus)
      }
    }
    commit(statuses.filter((s) => s.id !== id))
  }

  const addCustom = () => {
    const label = newLabel.trim()
    if (!label) return
    const id = "custom_" + (label.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "_").replace(/^_|_$/g, "") || "status") + "_" + Date.now().toString(36).slice(-4)
    commit([
      ...statuses,
      { id, label, category: newCategory, order: statuses.length, builtin: false },
    ])
    setNewLabel("")
    setNewCategory("open")
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Статусы</h3>
      {statuses.map((status, index) => (
        <div key={status.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
          <Input
            className="min-w-[8rem] flex-1"
            value={status.label}
            onChange={(e) => {
              const label = e.target.value
              commit(statuses.map((s) => (s.id === status.id ? { ...s, label } : s)))
            }}
          />
          <Select
            value={status.category}
            onChange={(e) => {
              const category = e.target.value as StatusDefinition["category"]
              commit(statuses.map((s) => (s.id === status.id ? { ...s, category } : s)))
            }}
            className="w-auto"
          >
            <option value="open">Открытый</option>
            <option value="done">Завершён</option>
            <option value="cancelled">Отмена</option>
          </Select>
          <Button size="sm" variant="ghost" onClick={() => commit(moveItem(statuses, index, -1))} disabled={index === 0}>
            ↑
          </Button>
          <Button size="sm" variant="ghost" onClick={() => commit(moveItem(statuses, index, 1))} disabled={index === statuses.length - 1}>
            ↓
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              commit(statuses.map((s) => (s.id === status.id ? { ...s, hidden: !s.hidden } : s)))
            }
          >
            {status.hidden ? "Показать" : "Скрыть"}
          </Button>
          {!status.builtin && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => { if (window.confirm(`Удалить статус «${status.label}»?`)) removeStatus(status.id) }}
              title="Задачи с этим статусом будут переведены на запасной статус"
            >
              Удалить
            </Button>
          )}
          <span className="text-[10px] text-muted">{status.id}</span>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Input
          className="min-w-[8rem] flex-1"
          placeholder="Новый статус"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <Select
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value as StatusDefinition["category"])}
          className="w-auto"
        >
          <option value="open">Открытый</option>
          <option value="done">Завершён</option>
          <option value="cancelled">Отмена</option>
        </Select>
        <Button size="sm" onClick={addCustom} disabled={!newLabel.trim()}>
          Добавить
        </Button>
        <Button size="sm" variant="secondary" onClick={() => commit(defaultTaskStatuses())}>
          Сбросить статусы
        </Button>
      </div>
    </div>
  )
}

function PriorityCatalogEditor() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const tasks = useNexora((s) => s.tasks)
  const updateTask = useNexora((s) => s.updateTask)
  const priorities = getTaskPriorityDefinitions(settings)
  const [newLabel, setNewLabel] = useState("")

  const commit = (next: PriorityDefinition[]) => {
    updateSettings({
      taskPriorities: next.map((p, order) => ({ ...p, order })),
      taskPriorityLabels: Object.fromEntries(next.map((p) => [p.id, p.label])),
    })
  }

  const removePriority = (id: string) => {
    const affected = tasks.filter((t) => t.priority === id && !t.deletedAt)
    if (affected.length > 0) {
      const fallback = getFallbackPriorityId(settings, id)
      for (const task of affected) {
        updateTask(task.id, { priority: fallback as Priority })
      }
    }
    commit(priorities.filter((p) => p.id !== id))
  }

  const addCustom = () => {
    const label = newLabel.trim()
    if (!label) return
    const id = "custom_" + (label.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "_").replace(/^_|_$/g, "") || "priority") + "_" + Date.now().toString(36).slice(-4)
    commit([...priorities, { id, label, order: priorities.length, builtin: false }])
    setNewLabel("")
  }

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <h3 className="text-sm font-medium">Приоритеты</h3>
      {priorities.map((priority, index) => (
        <div key={priority.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
          <Input
            className="min-w-[8rem] flex-1"
            value={priority.label}
            onChange={(e) => {
              const label = e.target.value
              commit(priorities.map((p) => (p.id === priority.id ? { ...p, label } : p)))
            }}
          />
          <Button size="sm" variant="ghost" onClick={() => commit(moveItem(priorities, index, -1))} disabled={index === 0}>
            ↑
          </Button>
          <Button size="sm" variant="ghost" onClick={() => commit(moveItem(priorities, index, 1))} disabled={index === priorities.length - 1}>
            ↓
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              commit(priorities.map((p) => (p.id === priority.id ? { ...p, hidden: !p.hidden } : p)))
            }
          >
            {priority.hidden ? "Показать" : "Скрыть"}
          </Button>
          {!priority.builtin && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => { if (window.confirm(`Удалить приоритет «${priority.label}»?`)) removePriority(priority.id) }}
              title="Задачи с этим приоритетом будут переведены на запасной приоритет"
            >
              Удалить
            </Button>
          )}
          <span className="text-[10px] text-muted">{priority.id}</span>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Input
          className="min-w-[8rem] flex-1"
          placeholder="Новый приоритет"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <Button size="sm" onClick={addCustom} disabled={!newLabel.trim()}>
          Добавить
        </Button>
        <Button size="sm" variant="secondary" onClick={() => commit(defaultTaskPriorities())}>
          Сбросить приоритеты
        </Button>
      </div>
    </div>
  )
}


function FinanceCategoryEditor({
  title,
  values,
  onChange,
}: {
  title: string
  values: string[]
  onChange: (values: string[]) => void
}) {
  const [draft, setDraft] = useState("")

  const add = () => {
    const value = draft.trim()
    if (!value || values.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())) return
    onChange([...values, value])
    setDraft("")
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="space-y-2">
        {values.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              className="min-w-0 flex-1"
              value={value}
              onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
              aria-label={title + " — категория " + (index + 1)}
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={values.length <= 1}
              onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))}
              aria-label={"Удалить категорию " + value}
            >
              Удалить
            </Button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          className="min-w-0 flex-1"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add() } }}
          placeholder="Новая категория"
        />
        <Button size="sm" onClick={add} disabled={!draft.trim()}>Добавить</Button>
      </div>
    </div>
  )
}

function FinanceSettingsEditor() {
  const settings = useNexora((state) => state.settings)
  const updateSettings = useNexora((state) => state.updateSettings)
  const [currencyDraft, setCurrencyDraft] = useState("")
  const currencies = settings.financeCurrencies?.length ? settings.financeCurrencies : DEFAULT_FINANCE_CURRENCIES
  const incomeCategories = settings.financeIncomeCategories?.length ? settings.financeIncomeCategories : DEFAULT_FINANCE_INCOME_CATEGORIES
  const expenseCategories = settings.financeExpenseCategories?.length ? settings.financeExpenseCategories : DEFAULT_FINANCE_EXPENSE_CATEGORIES
  const defaultCurrency = currencies.includes(settings.financeDefaultCurrency ?? "")
    ? settings.financeDefaultCurrency as string
    : currencies[0]

  const addCurrency = () => {
    const code = currencyDraft.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(code) || currencies.includes(code)) return
    updateSettings({
      financeCurrencies: [...currencies, code],
      financeDefaultCurrency: defaultCurrency ?? code,
    })
    setCurrencyDraft("")
  }

  const removeCurrency = (code: string) => {
    if (currencies.length <= 1) return
    const next = currencies.filter((item) => item !== code)
    updateSettings({
      financeCurrencies: next,
      financeDefaultCurrency: defaultCurrency === code ? next[0] : defaultCurrency,
    })
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div>
          <h2 className="font-medium">Валюты</h2>
          <p className="mt-1 text-xs text-muted">Добавляй валюты по трёхбуквенному коду ISO 4217: EUR, USD, RUB, GBP, PLN и другие. Удаление валюты не меняет уже сохранённые операции.</p>
        </div>
        <label className="block space-y-1 text-xs text-muted">
          Валюта по умолчанию
          <Select value={defaultCurrency} onChange={(event) => updateSettings({ financeDefaultCurrency: event.target.value })}>
            {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
          </Select>
        </label>
        <div className="space-y-2">
          {currencies.map((code) => (
            <div key={code} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
              <span className="text-sm font-medium">{code}{code === defaultCurrency ? <span className="ml-2 text-xs text-muted">По умолчанию</span> : null}</span>
              <Button size="sm" variant="ghost" disabled={currencies.length <= 1} onClick={() => removeCurrency(code)}>Удалить</Button>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            className="min-w-0 flex-1 uppercase"
            value={currencyDraft}
            maxLength={3}
            onChange={(event) => setCurrencyDraft(event.target.value.replace(/[^a-z]/gi, "").toUpperCase())}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCurrency() } }}
            placeholder="Например, GBP"
          />
          <Button size="sm" onClick={addCurrency} disabled={!/^[A-Z]{3}$/.test(currencyDraft) || currencies.includes(currencyDraft)}>Добавить</Button>
        </div>
      </Card>

      <Card className="space-y-5 p-4">
        <div>
          <h2 className="font-medium">Категории операций</h2>
          <p className="mt-1 text-xs text-muted">Переименовывай существующие категории, добавляй свои или удаляй ненужные. Старые операции сохранят прежние названия.</p>
        </div>
        <FinanceCategoryEditor
          title="Категории доходов"
          values={incomeCategories}
          onChange={(values) => updateSettings({ financeIncomeCategories: values })}
        />
        <div className="border-t border-border" />
        <FinanceCategoryEditor
          title="Категории расходов"
          values={expenseCategories}
          onChange={(values) => updateSettings({ financeExpenseCategories: values })}
        />
      </Card>
    </div>
  )
}

export function SettingsPage() {
  const settings = useNexora((s) => s.settings)
  const tasks = useNexora((s) => s.tasks)
  const updateSettings = useNexora((s) => s.updateSettings)
  const loadDemoData = useNexora((s) => s.loadDemoData)
  const importTasks = useNexora((s) => s.importTasks)
  const backupInputRef = useRef<HTMLInputElement | null>(null)
  const csvInputRef = useRef<HTMLInputElement | null>(null)
  const [importPreview, setImportPreview] = useState<ParsedNexoraBackup | null>(null)
  const [importError, setImportError] = useState("")
  const [importNotice, setImportNotice] = useState("")
  const [csvPreview, setCsvPreview] = useState<TaskCsvImportResult | null>(null)
  const [csvError, setCsvError] = useState("")
  const [csvNotice, setCsvNotice] = useState("")
  const [csvConflictMode, setCsvConflictMode] = useState<TaskCsvConflictMode>("skip")
  const [activeSettingsTab, setActiveSettingsTab] = useState<"general" | "tasks" | "reminders" | "automation" | "data" | "personal" | "finance">("general")

  const deleteAllData = async () => {
    const confirmation = window.prompt(
      "Это действие безвозвратно удалит все задачи, проекты, финансы, привычки, цели, книги, записи дневника, настройки и локальные данные Nexora. Перед продолжением введите УДАЛИТЬ.",
    )
    if (confirmation !== "УДАЛИТЬ") return

    let legacyDatabaseDeleted = false
    try {
      await db.delete()
      legacyDatabaseDeleted = true
    } catch (error) {
      console.error("Не удалось удалить устаревшую локальную базу Nexora:", error)
    }

    useNexora.getState().replaceAll({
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
      settings: { ...defaultSettings(), initialized: true },
      automationRules: [],
      automationRuns: [],
    })
    useUI.setState({
      taskId: null,
      taskOccurrence: null,
      savedTaskViews: [],
      taskTableColumns: [...DEFAULT_TASK_TABLE_COLUMNS],
      kanbanGroupBy: "status",
      taskTemplates: [],
      timelineNotes: [],
    })
    setImportPreview(null)
    setImportError("")
    setImportNotice(
      legacyDatabaseDeleted
        ? "Все данные Nexora удалены. Приложение готово к работе с чистого профиля."
        : "Основной профиль очищен, но старую базу IndexedDB удалить не удалось. Закройте другие окна Nexora и повторите удаление.",
    )
    setCsvPreview(null)
    setCsvError("")
    setCsvNotice("")
  }
  const existingTaskIds = new Set(tasks.map((task) => task.id))
  const csvConflictCount = csvPreview?.tasks.filter((task) => existingTaskIds.has(task.id)).length ?? 0

  const exportBackup = () => {
    const data = useNexora.getState()
    const ui = useUI.getState()
    const backup = createNexoraBackup(data, {
      savedTaskViews: ui.savedTaskViews,
      taskTableColumns: ui.taskTableColumns,
      kanbanGroupBy: ui.kanbanGroupBy,
      taskTemplates: ui.taskTemplates,
    })
    downloadJsonBackup(backup, "nexora-backup")
    setImportNotice("JSON-бэкап создан. Храните файл отдельно от устройства.")
    setImportError("")
  }

  const exportTasksCsv = () => {
    const current = useNexora.getState()
    downloadTasksCsv(serializeTasksCsv(current.tasks, { columns: current.settings.taskCsvExportFields }))
    setCsvNotice("CSV-файл задач создан.")
    setCsvError("")
  }

  const exportCalendarIcs = () => {
    const current = useNexora.getState()
    downloadTasksIcs(
      serializeTasksIcs(current.tasks, {
        calendarName: current.settings.displayName?.trim() || "Nexora",
      }),
    )
    setCsvNotice("Файл календаря ICS создан.")
    setCsvError("")
  }

  const selectTasksCsvFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return

    setCsvNotice("")
    setCsvError("")
    setCsvPreview(null)

    if (file.size > MAX_TASK_CSV_FILE_BYTES) {
      setCsvError("CSV-файл слишком большой. Максимальный размер — 25 МБ.")
      return
    }

    try {
      setCsvPreview(parseTasksCsv(await file.text()))
    } catch (error) {
      setCsvError(error instanceof Error ? error.message : "Не удалось проверить CSV-файл.")
    }
  }

  const applyTasksCsvImport = () => {
    if (!csvPreview || csvPreview.tasks.length === 0) return
    try {
      const result = importTasks(csvPreview.tasks, csvConflictMode)
      setCsvNotice(
        `Импорт завершён: создано ${result.created}, обновлено ${result.updated}, пропущено ${result.skipped}.`,
      )
      setCsvPreview(null)
      setCsvError("")
    } catch (error) {
      setCsvError(error instanceof Error ? error.message : "Не удалось импортировать задачи из CSV.")
    }
  }

  const selectBackupFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return

    setImportNotice("")
    setImportError("")
    setImportPreview(null)

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setImportError("Файл слишком большой. Максимальный размер — 25 МБ.")
      return
    }

    try {
      const parsed = parseNexoraBackup(await file.text())
      setImportPreview(parsed)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Не удалось проверить резервную копию.")
    }
  }

  const restoreBackup = () => {
    if (!importPreview) return
    const confirmed = window.confirm(
      "Восстановление полностью заменит текущие данные Nexora. Перед заменой будет скачан отдельный JSON-бэкап текущего профиля. Продолжить?",
    )
    if (!confirmed) return

    try {
      const currentData: Persisted = useNexora.getState()
      const currentUI = useUI.getState()
      const safetyBackup = createNexoraBackup(currentData, {
        savedTaskViews: currentUI.savedTaskViews,
        taskTableColumns: currentUI.taskTableColumns,
        kanbanGroupBy: currentUI.kanbanGroupBy,
        taskTemplates: currentUI.taskTemplates,
      })
      downloadJsonBackup(safetyBackup, "nexora-pre-restore")

      useNexora.getState().replaceAll(importPreview.data)
      if (importPreview.ui) {
        useUI.setState(importPreview.ui)
      }

      setImportPreview(null)
      setImportNotice("Данные восстановлены. Предыдущий профиль сохранён в скачанном файле nexora-pre-restore.")
      setImportError("")
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Не удалось восстановить резервную копию.")
    }
  }

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-xl">
      <h1 className="text-2xl font-semibold">Настройки</h1>
      <nav aria-label="Разделы настроек" className="flex gap-2 overflow-x-auto border-b border-border pb-2">
        {([
          ["general", "Основные"], ["tasks", "Задачи"], ["finance", "Финансы"], ["reminders", "Напоминания"], ["automation", "Автоматизация"], ["personal", "Персонализация"], ["data", "Данные"],
        ] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setActiveSettingsTab(id)} className={`shrink-0 rounded-xl px-3 py-2 text-sm transition ${activeSettingsTab === id ? "bg-white/10 text-foreground" : "text-muted hover:bg-white/5 hover:text-foreground"}`}>{label}</button>)}
      </nav>

      {activeSettingsTab === "general" && <>
      <Card className="p-4 space-y-4">
        <div>
          <label className="text-sm text-muted">Имя</label>
          <Input
            value={settings.displayName}
            onChange={(e) => updateSettings({ displayName: e.target.value })}
            placeholder="Как к тебе обращаться"
          />
        </div>

        <div>
          <label className="text-sm text-muted">Тема</label>
          <Select
            value={settings.theme}
            onChange={(e) => updateSettings({ theme: e.target.value as ThemeMode })}
          >
            <option value="dark">Тёмная</option>
            <option value="light">Светлая</option>
            <option value="system">Системная</option>
          </Select>
        </div>

        <div>
          <label className="text-sm text-muted">Акцентный цвет</label>
          <Input
            type="color"
            value={settings.accent}
            onChange={(e) => updateSettings({ accent: e.target.value })}
            className="h-10 w-20 p-1"
          />
        </div>

        <div>
          <label className="text-sm text-muted">Неделя начинается с</label>
          <Select
            value={String(settings.weekStartsOn)}
            onChange={(e) => updateSettings({ weekStartsOn: Number(e.target.value) as 0 | 1 })}
          >
            <option value="1">Понедельника</option>
            <option value="0">Воскресенья</option>
          </Select>
        </div>

      </Card>

      </>}

      {activeSettingsTab === "tasks" && <>
      <Card className="p-4 space-y-4">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3">
          <input
            type="checkbox"
            checked={settings.showAdvancedTaskTools === true}
            onChange={(event) => updateSettings({ showAdvancedTaskTools: event.target.checked })}
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
          />
          <span>
            <span className="block text-sm font-medium">Расширенные инструменты задач</span>
            <span className="mt-1 block text-xs text-muted">
              Включить расширенный фильтр, сохранённые представления и шаблоны на странице задач.
            </span>
          </span>
        </label>
        <div>
          <h2 className="font-medium">Статусы и приоритеты задач</h2>
          <p className="mt-1 text-xs text-muted">
            Можно переименовывать, скрывать, менять порядок и добавлять свои статусы и приоритеты.
            Скрытые значения не показываются в списках, но остаются на уже существующих задачах.
          </p>
        </div>

        <StatusCatalogEditor />

        <PriorityCatalogEditor />
      </Card>
      <KanbanWipSettingsCard />
      <CsvExportSettingsCard />

      </>}

      {activeSettingsTab === "finance" && <FinanceSettingsEditor />}\n\n      {activeSettingsTab === "automation" && <AutomationSettingsCard />}

      {activeSettingsTab === "reminders" && <>
      <Card className="p-4 space-y-4">
        <div>
          <h2 className="font-medium">Напоминания и уведомления</h2>
          <p className="mt-1 text-xs text-muted">
            Выберите категории для центра напоминаний и системных уведомлений. Сами системные уведомления работают,
            пока Nexora открыта и браузер выдал разрешение.
          </p>
        </div>
        <div className="space-y-2">
          {REMINDER_CATEGORY_OPTIONS.map((option) => {
            const enabled = settings.reminderPreferences?.[option.id] !== false
            return (
              <label key={option.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{option.label}</span>
                  <span className="block text-xs text-muted">{option.detail}</span>
                </span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={() => updateSettings({
                    reminderPreferences: {
                      ...settings.reminderPreferences,
                      [option.id]: !enabled,
                    },
                  })}
                  aria-label={option.label}
                  className="h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                />
              </label>
            )
          })}
        </div>
        {typeof window !== "undefined" && "Notification" in window ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {settings.notificationsEnabled ? (
              <Button variant="secondary" onClick={() => updateSettings({ notificationsEnabled: false })}>
                Отключить системные уведомления
              </Button>
            ) : (
              <Button
                onClick={async () => {
                  const permission = await Notification.requestPermission()
                  updateSettings({ notificationsEnabled: permission === "granted" })
                }}
              >
                Разрешить системные уведомления
              </Button>
            )}
            <span className="text-xs text-muted">
              Статус браузера:{" "}
              {Notification.permission === "granted"
                ? "разрешено"
                : Notification.permission === "denied"
                  ? "запрещено"
                  : "не запрошено"}
            </span>
          </div>
        ) : (
          <p className="text-xs text-amber-400">Этот браузер не поддерживает системные уведомления.</p>
        )}
        <p className="text-xs text-muted">
          Центр напоминаний внутри Nexora работает независимо от разрешения браузера. При отключении категории
          она скрывается из центра и не создаёт системных уведомлений. Фоновая доставка после закрытия браузера
          по-прежнему требует отдельного Push-сервера.
        </p>
      </Card>

      </>}

      {activeSettingsTab === "data" && <>
      <AutomaticBackupSettingsCard />
      <Card className="p-4 space-y-3">
        <div>
          <h2 className="font-medium">Данные</h2>
          <p className="text-xs text-muted">
            Бэкап содержит коллекции Nexora, таймер, настройки, правила автоматизации, сохранённые представления,
            выбранные колонки, группировку Kanban и шаблоны задач. Демо-профиль полностью заменяет текущие данные
            и создаёт историю активности за последние шесть месяцев.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportBackup}>
            Экспорт JSON-бэкапа
          </Button>
          <Button variant="secondary" onClick={() => backupInputRef.current?.click()}>
            Проверить и восстановить из файла
          </Button>
          <Button variant="secondary" onClick={exportTasksCsv}>
            Экспорт задач CSV
          </Button>
          <Button variant="secondary" onClick={exportCalendarIcs}>
            Экспорт календаря ICS
          </Button>
          <Button variant="secondary" onClick={() => csvInputRef.current?.click()}>
            Импорт задач CSV
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const confirmed = window.confirm(
                "Загрузка демо-данных заменит текущий профиль Nexora. Перед этим приложение автоматически скачает резервную копию текущих данных. Продолжить?",
              )
              if (!confirmed) return
              const currentData: Persisted = useNexora.getState()
              const currentUI = useUI.getState()
              downloadJsonBackup(createNexoraBackup(currentData, {
                savedTaskViews: currentUI.savedTaskViews,
                taskTableColumns: currentUI.taskTableColumns,
                kanbanGroupBy: currentUI.kanbanGroupBy,
                taskTemplates: currentUI.taskTemplates,
              }), "nexora-pre-demo")
              loadDemoData()
              useUI.setState({
                taskId: null,
                taskOccurrence: null,
                savedTaskViews: [
                  { id: "demo-view-week", name: "На этой неделе", filter: "all", priorityFilter: "all", projectFilter: "", sortBy: "due", quickFilter: "week", search: "", layout: "list" },
                  { id: "demo-view-focus", name: "Важные задачи", filter: "all", priorityFilter: "high", projectFilter: "", sortBy: "priority", quickFilter: "all", search: "", layout: "kanban" },
                ],
                taskTableColumns: ["title", "status", "priority", "dueDate", "projects", "tags", "estimate", "actual"],
                kanbanGroupBy: "status",
                taskTemplates: [
                  { id: "demo-template-weekly", name: "Недельный обзор", title: "Подвести итоги недели", category: "Планирование", priority: "medium", estimatedMinutes: 30, tags: ["обзор", "планирование"], updatedAt: new Date().toISOString() },
                  { id: "demo-template-focus", name: "Фокус-сессия", title: "Выполнить одну важную задачу", category: "Работа", priority: "high", estimatedMinutes: 50, tags: ["фокус"], updatedAt: new Date().toISOString() },
                  { id: "demo-template-personal", name: "Личное дело", title: "Выделить время на личные дела", category: "Личное", priority: "low", estimatedMinutes: 25, tags: ["личное"], updatedAt: new Date().toISOString() },
                ],
                timelineNotes: [],
              })
              setImportNotice("Демо-профиль за 6 месяцев загружен. Все разделы заполнены тестовыми данными.")
              setImportError("")
              setCsvNotice("")
              setCsvError("")
            }}
          >
            Загрузить демо-данные за 6 месяцев
          </Button>
        </div>
        <div className="mt-4 space-y-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3">
          <div>
            <h3 className="text-sm font-medium text-red-400">Удаление всех данных</h3>
            <p className="mt-1 text-xs text-muted">
              Безвозвратно удаляет локальный профиль, включая задачи, проекты, финансы, книги, привычки,
              дневник, настройки и сохранённые представления. Сначала экспортируйте JSON-бэкап, если хотите
              иметь возможность восстановить данные.
            </p>
          </div>
          <Button variant="secondary" className="border-red-500/40 text-red-400 hover:bg-red-500/10" onClick={deleteAllData}>
            Удалить все данные
          </Button>
        </div>
        <input
          ref={backupInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={selectBackupFile}
        />
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={selectTasksCsvFile}
        />
        {csvError && <p role="alert" className="text-sm text-red-400">{csvError}</p>}
        {csvNotice && <p role="status" className="text-sm text-emerald-400">{csvNotice}</p>}
        {csvPreview && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <div>
              <h3 className="text-sm font-medium">Предпросмотр импорта CSV</h3>
              <p className="mt-1 text-xs text-muted">
                Строк в файле: {csvPreview.totalRows} · корректных задач: {csvPreview.tasks.length} ·
                ошибок: {csvPreview.errors.length}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>Новые задачи: <strong>{csvPreview.tasks.length - csvConflictCount}</strong></div>
              <div>Совпадающие ID: <strong>{csvConflictCount}</strong></div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Как обрабатывать совпадающие ID</label>
              <Select value={csvConflictMode} onChange={(event) => setCsvConflictMode(event.target.value as TaskCsvConflictMode)}>
                <option value="skip">Пропускать существующие задачи (безопасно)</option>
                <option value="update">Обновлять существующие задачи</option>
              </Select>
            </div>
            {csvPreview.warnings.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs text-amber-400">
                {csvPreview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            )}
            {csvPreview.errors.length > 0 && (
              <div className="space-y-1 text-xs text-red-400">
                <p>Проблемные строки (показаны первые 5):</p>
                {csvPreview.errors.slice(0, 5).map((error) => (
                  <p key={error.row}>Строка {error.row}: {error.message}</p>
                ))}
              </div>
            )}
            <p className="text-xs text-muted">
              CSV содержит только задачи. Для резервного копирования проектов, привычек, таймера и настроек используйте JSON.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={applyTasksCsvImport} disabled={csvPreview.tasks.length === 0}>
                Импортировать {csvPreview.tasks.length} задач
              </Button>
              <Button variant="ghost" onClick={() => setCsvPreview(null)}>Отмена</Button>
            </div>
          </div>
        )}
        {importError && <p role="alert" className="text-sm text-red-400">{importError}</p>}
        {importNotice && <p role="status" className="text-sm text-emerald-400">{importNotice}</p>}
        {importPreview && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <div>
              <h3 className="text-sm font-medium">Предпросмотр резервной копии</h3>
              <p className="mt-1 text-xs text-muted">
                {importPreview.isLegacy ? "Старый формат JSON" : "Формат Nexora v1"} ·
                {importPreview.exportedAt ? " экспортировано " + new Date(importPreview.exportedAt).toLocaleString() : " дата экспорта не указана"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>Задачи: <strong>{importPreview.data.tasks.length}</strong></div>
              <div>Проекты: <strong>{importPreview.data.projects.length}</strong></div>
              <div>Направления: <strong>{importPreview.data.directions.length}</strong></div>
              <div>Привычки: <strong>{importPreview.data.habits.length}</strong></div>
              <div>Записи дневника: <strong>{importPreview.data.entries.length}</strong></div>
              <div>Цели: <strong>{importPreview.data.goals.length}</strong></div>
              <div>Сессии: <strong>{importPreview.data.sessions.length}</strong></div>
              <div>Правила автоматизации: <strong>{importPreview.data.automationRules?.length ?? 0}</strong></div>
            </div>
            {importPreview.ui && (
              <p className="text-xs text-muted">
                Также восстановятся {importPreview.ui.savedTaskViews?.length ?? 0} представлений задач и{" "}
                {importPreview.ui.taskTemplates?.length ?? 0} шаблонов.
              </p>
            )}
            {importPreview.warnings.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs text-amber-400">
                {importPreview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            )}
            <p className="text-xs text-muted">
              Восстановление заменит текущий профиль. Перед заменой будет автоматически скачана резервная копия
              текущего состояния.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={restoreBackup}>Скачать страховочную копию и восстановить</Button>
              <Button variant="ghost" onClick={() => setImportPreview(null)}>Отмена</Button>
            </div>
          </div>
        )}
      </Card>

      </>}

      {activeSettingsTab === "personal" && <>
      <ProductivitySettingsCard />
      <WellbeingSettingsCard />
      <ModulesSettingsCard />
      </>}

    </div>
  )
}
