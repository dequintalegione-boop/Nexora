export interface AnalyticsReportTask {
  date: string
  title: string
  status: string
  priority: string
  details?: string
}

export interface AnalyticsReportHabit {
  title: string
  completed: number
  scheduled: number
  rate: number
  streak: number
}

export interface AnalyticsReportJournalEntry {
  date: string
  title: string
  mood?: number
  energy?: number
  details?: string
}

export interface AnalyticsReportFocusSession {
  date: string
  title: string
  kind: string
  durationMinutes: number
  details?: string
}

export interface AnalyticsReportProject {
  title: string
  status: string
  progress: number
}

export interface AnalyticsReportGoal {
  title: string
  status: string
  progress: number
  horizon: string
}

export interface AnalyticsReportData {
  periodLabel: string
  startDate: string
  endDate: string
  taskCount: number
  doneTaskCount: number
  taskRate: number
  previousTaskRate: number
  activeHabitCount: number
  averageHabitRate: number
  averageMood: number | null
  averageEnergy: number | null
  journalEntryCount: number
  focusSessionCount: number
  totalFocusMinutes: number
  tasks: AnalyticsReportTask[]
  habits: AnalyticsReportHabit[]
  journalEntries: AnalyticsReportJournalEntry[]
  focusSessions: AnalyticsReportFocusSession[]
  projects: AnalyticsReportProject[]
  goals: AnalyticsReportGoal[]
}

type CsvValue = string | number | null | undefined

function isSpreadsheetFormulaText(value: string): boolean {
  let index = 0
  while (index < value.length && value.charCodeAt(index) <= 0x20) index += 1
  const first = value[index]
  return first === "=" || first === "+" || first === "-" || first === "@"
}

function encodeCsvCell(value: CsvValue): string {
  if (value === undefined || value === null) return '""'
  let text = String(value)
  if (typeof value === "string" && isSpreadsheetFormulaText(text)) {
    text = "'" + text
  }
  return '"' + text.replace(/"/g, '""') + '"'
}

/**
 * Serialize the currently visible analytics scope into a spreadsheet-safe CSV.
 * The file contains a summary followed by the underlying records used by the page.
 */
export function serializeAnalyticsReportCsv(data: AnalyticsReportData): string {
  const rows: CsvValue[][] = [
    ["Раздел", "Дата", "Название", "Показатель", "Значение", "Детали"],
  ]

  const addSummary = (name: string, value: CsvValue, details = "") => {
    rows.push(["Сводка", data.startDate + " — " + data.endDate, name, "Значение", value, details])
  }

  addSummary("Период", data.periodLabel)
  addSummary(
    "Выполнение задач",
    data.taskRate + "%",
    data.doneTaskCount + " из " + data.taskCount + "; предыдущий период: " + data.previousTaskRate + "%",
  )
  addSummary("Среднее выполнение привычек", data.averageHabitRate + "%", "Активных привычек: " + data.activeHabitCount)
  addSummary(
    "Настроение / энергия",
    String(data.averageMood ?? "—") + " / " + String(data.averageEnergy ?? "—"),
    "Записей дневника: " + data.journalEntryCount,
  )
  addSummary(
    "Фокус-время",
    data.totalFocusMinutes + " мин",
    "Сессий: " + data.focusSessionCount,
  )

  for (const task of data.tasks) {
    rows.push([
      "Задача",
      task.date,
      task.title,
      "Статус",
      task.status,
      ["Приоритет: " + task.priority, task.details].filter(Boolean).join(" · "),
    ])
  }

  for (const habit of data.habits) {
    rows.push([
      "Привычка",
      data.startDate + " — " + data.endDate,
      habit.title,
      "Выполнение",
      habit.completed + "/" + habit.scheduled + " (" + habit.rate + "%)",
      "Текущая серия: " + habit.streak,
    ])
  }

  for (const entry of data.journalEntries) {
    rows.push([
      "Дневник",
      entry.date,
      entry.title,
      "Настроение / энергия",
      (entry.mood ?? "—") + " / " + (entry.energy ?? "—"),
      entry.details ?? "",
    ])
  }

  for (const session of data.focusSessions) {
    rows.push([
      "Фокус-сессия",
      session.date,
      session.title,
      "Длительность",
      session.durationMinutes + " мин",
      ["Тип: " + session.kind, session.details].filter(Boolean).join(" · "),
    ])
  }

  for (const project of data.projects) {
    rows.push([
      "Проект",
      "",
      project.title,
      "Текущий прогресс",
      project.progress + "%",
      "Статус: " + project.status + " · показатель на момент экспорта",
    ])
  }

  for (const goal of data.goals) {
    rows.push([
      "Цель",
      "",
      goal.title,
      "Текущий прогресс",
      goal.progress + "%",
      "Статус: " + goal.status + " · горизонт: " + goal.horizon + " · показатель на момент экспорта",
    ])
  }

  return "\uFEFF" + rows.map((row) => row.map(encodeCsvCell).join(",")).join("\r\n") + "\r\n"
}
