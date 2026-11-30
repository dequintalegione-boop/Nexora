import test from "node:test"
import assert from "node:assert/strict"
import { serializeAnalyticsReportCsv, type AnalyticsReportData } from "./analytics-report.ts"

const sample: AnalyticsReportData = {
  periodLabel: "1–7 ноября 2026",
  startDate: "2026-11-01",
  endDate: "2026-11-07",
  taskCount: 3,
  doneTaskCount: 2,
  taskRate: 67,
  previousTaskRate: 50,
  activeHabitCount: 1,
  averageHabitRate: 80,
  averageMood: 4.2,
  averageEnergy: 3.8,
  journalEntryCount: 2,
  focusSessionCount: 1,
  totalFocusMinutes: 45,
  tasks: [{
    date: "2026-11-03",
    title: 'Подготовить отчёт, "версия 2"',
    status: "done",
    priority: "high",
    details: "Проект Nexora",
  }],
  habits: [{ title: "Чтение", completed: 4, scheduled: 5, rate: 80, streak: 3 }],
  journalEntries: [{
    date: "2026-11-04",
    title: "Запись в дневнике",
    mood: 4,
    energy: 3,
    details: "Хороший день",
  }],
  focusSessions: [{
    date: "2026-11-05",
    title: "Работа над Nexora",
    kind: "focus",
    durationMinutes: 45,
    details: "Задача: task-1",
  }],
  projects: [{ title: "Nexora", status: "active", progress: 35 }],
  goals: [{ title: "Завершить проект", status: "active", progress: 60, horizon: "long_term" }],
}

test("analytics report CSV includes the selected-period summary and records", () => {
  const csv = serializeAnalyticsReportCsv(sample)

  assert.ok(csv.startsWith("\uFEFF"))
  assert.match(csv, /"Сводка"/)
  assert.match(csv, /"Выполнение задач","Значение","67%"/)
  assert.match(csv, /"Подготовить отчёт, ""версия 2"""/)
  assert.match(csv, /"Привычка"/)
  assert.match(csv, /"Дневник"/)
  assert.match(csv, /"Фокус-сессия"/)
  assert.match(csv, /"Проект"/)
  assert.match(csv, /"Цель"/)
  assert.ok(csv.endsWith("\r\n"))
})

test("analytics report CSV protects formula-like text in names and details", () => {
  const csv = serializeAnalyticsReportCsv({
    ...sample,
    tasks: [{
      date: "2026-11-03",
      title: " =HYPERLINK(\"https://example.com\")",
      status: "planned",
      priority: "none",
      details: "Обычные детали",
    }],
    journalEntries: [{
      date: "2026-11-04",
      title: "@cmd",
      details: "\t+SUM(1,1)",
    }],
    goals: [{ title: "-2+3", status: "active", progress: 10, horizon: "long_term" }],
  })

  assert.ok(csv.includes("\"' =HYPERLINK(\"\"https://example.com\"\")\""))
  assert.ok(csv.includes("\"'\t+SUM(1,1)\""))
  assert.ok(csv.includes("\"'@cmd\""))
  assert.ok(csv.includes("\"'-2+3\""))
})

test("analytics report CSV remains valid when optional record collections are empty", () => {
  const csv = serializeAnalyticsReportCsv({
    ...sample,
    tasks: [],
    habits: [],
    journalEntries: [],
    focusSessions: [],
    projects: [],
    goals: [],
  })

  assert.match(csv, /"Период"/)
  assert.equal((csv.match(/"Сводка"/g) ?? []).length, 5)
})
