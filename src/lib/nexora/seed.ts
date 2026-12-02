import type { Persisted, Task, TimeSession, FinanceTransaction, HabitLog, DailyEntry, ReadingItem } from "./types"
import { defaultSettings } from "./store"
import { isoDate } from "./dates"

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

function dayAtOffset(offset: number, hour = 12): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, hour, 0, 0, 0)
}

function stamp(date: Date): string {
  return date.toISOString()
}

function mondayOf(date: Date): string {
  const value = new Date(date)
  value.setDate(value.getDate() - ((value.getDay() + 6) % 7))
  return isoDate(value)
}

const TASK_TITLES = [
  "Разобрать входящие задачи", "Подготовить план на неделю", "Обновить документацию проекта",
  "Проверить идеи и заметки", "Ответить на важные сообщения", "Подготовить материалы к встрече",
  "Разобрать почту и файлы", "Подвести итоги недели", "Обновить список приоритетов",
  "Проверить бюджет месяца", "Подготовить отчёт по результатам", "Выделить время на обучение",
  "Навести порядок в рабочем пространстве", "Сверить план и фактический результат",
  "Подготовить следующий этап проекта", "Разобрать накопившиеся мелкие дела",
]
const HABIT_DEFINITIONS = [
  { title: "Утренняя зарядка", measurementType: "boolean" as const, schedule: [1, 2, 3, 4, 5, 6, 0] },
  { title: "Вода", measurementType: "number" as const, unit: "стаканов", targetValue: 8, schedule: [1, 2, 3, 4, 5, 6, 0] },
  { title: "Чтение", measurementType: "duration" as const, unit: "мин", targetValue: 20, schedule: [1, 2, 3, 4, 5, 6, 0] },
  { title: "Прогулка", measurementType: "duration" as const, unit: "мин", targetValue: 30, schedule: [1, 2, 3, 4, 5, 6, 0] },
  { title: "Без телефона перед сном", measurementType: "boolean" as const, schedule: [1, 2, 3, 4, 5, 6, 0] },
]

/** A realistic six-month profile used only by the explicit demo-data action. */
export function buildDemoSeed(): Persisted {
  const today = new Date()
  const todayKey = isoDate(today)
  const directions = [
    { id: id("dir"), createdAt: stamp(dayAtOffset(175)), updatedAt: stamp(today), title: "Работа", color: "accent" as const, order: 0, description: "Рабочие задачи, развитие и проекты" },
    { id: id("dir"), createdAt: stamp(dayAtOffset(175)), updatedAt: stamp(today), title: "Личное", color: "ok" as const, order: 1, description: "Личные дела и повседневные планы" },
    { id: id("dir"), createdAt: stamp(dayAtOffset(175)), updatedAt: stamp(today), title: "Здоровье", color: "warn" as const, order: 2, description: "Самочувствие, спорт и восстановление" },
    { id: id("dir"), createdAt: stamp(dayAtOffset(160)), updatedAt: stamp(today), title: "Обучение", color: "accent" as const, order: 3, description: "Книги, курсы и новые навыки" },
  ]
  const projects = [
    { id: id("proj"), title: "Развитие Nexora", directionId: directions[0].id, priority: "high" as const, progress: 72, nextStep: "Завершить текущий этап и собрать обратную связь", tags: ["продукт", "разработка"] },
    { id: id("proj"), title: "Рабочие процессы", directionId: directions[0].id, priority: "medium" as const, progress: 88, nextStep: "Автоматизировать повторяющиеся задачи", tags: ["работа"] },
    { id: id("proj"), title: "Физическая форма", directionId: directions[2].id, priority: "high" as const, progress: 64, nextStep: "Сохранить регулярность тренировок", tags: ["спорт", "здоровье"] },
    { id: id("proj"), title: "Личное развитие", directionId: directions[3].id, priority: "medium" as const, progress: 53, nextStep: "Закончить текущую книгу", tags: ["обучение"] },
    { id: id("proj"), title: "Дом и быт", directionId: directions[1].id, priority: "low" as const, progress: 35, nextStep: "Разобрать список небольших улучшений", tags: ["личное"] },
  ].map((project, index) => ({
    ...project,
    createdAt: stamp(dayAtOffset(170 - index * 9)),
    updatedAt: stamp(dayAtOffset(index * 2)),
    status: "active" as const,
    progressMode: "manual" as const,
    description: "Демо-проект с историей изменений за последние месяцы.",
    stages: [
      { id: id("stage"), title: "Собрать план", completed: true, completedAt: stamp(dayAtOffset(130)) },
      { id: id("stage"), title: "Выполнить основную часть", completed: index < 3, completedAt: index < 3 ? stamp(dayAtOffset(48)) : undefined },
      { id: id("stage"), title: "Проверить результат", completed: false },
    ],
    history: [
      { at: stamp(dayAtOffset(100)), change: "Создан проект и определены первые шаги" },
      { at: stamp(dayAtOffset(48)), change: "Обновлён план и отмечен промежуточный результат" },
    ],
    journal: [
      { id: id("pj"), date: isoDate(dayAtOffset(35)), text: "Промежуточный обзор: основные задачи движутся по плану.", createdAt: stamp(dayAtOffset(35)) },
    ],
  }))

  const habits = HABIT_DEFINITIONS.map((habit, index) => ({
    id: id("habit"),
    createdAt: stamp(dayAtOffset(175 - index * 5)),
    updatedAt: stamp(dayAtOffset(index)),
    title: habit.title,
    measurementType: habit.measurementType,
    unit: "unit" in habit ? habit.unit : undefined,
    targetValue: "targetValue" in habit ? habit.targetValue : undefined,
    schedule: { days: habit.schedule },
    active: true,
    directionId: directions[2].id,
    startDate: isoDate(dayAtOffset(175 - index * 5)),
    reminderTime: index === 0 ? "08:00" : undefined,
  }))

  const tasks: Task[] = []
  for (let offset = 175; offset >= 0; offset -= 1) {
    const date = dayAtOffset(offset)
    const dateKey = isoDate(date)
    const count = offset % 7 === 0 ? 2 : offset % 3 === 0 ? 1 : 0
    for (let n = 0; n < count; n += 1) {
      const index = (offset * 3 + n * 5) % TASK_TITLES.length
      const project = projects[(offset + n) % projects.length]
      const isPast = offset > 2
      const done = isPast && (offset + n) % 5 !== 0
      const status = done ? "done" : offset <= 1 ? "in_progress" : offset % 2 ? "planned" : "inbox"
      const created = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9 + n, 10)
      const task: Task = {
        id: id("task"),
        createdAt: stamp(created),
        updatedAt: stamp(done ? new Date(created.getTime() + 3 * 60 * 60 * 1000) : date),
        title: TASK_TITLES[index],
        description: "Демонстрационная задача с контекстом, сроком и связью с проектом.",
        status,
        priority: (offset + n) % 11 === 0 ? "high" : (offset + n) % 4 === 0 ? "medium" : "low",
        projectId: project.id,
        projectIds: [project.id],
        directionId: project.directionId,
        scheduledDate: dateKey,
        dueDate: offset % 4 === 0 ? dateKey : undefined,
        estimatedMinutes: [15, 25, 45, 60, 90][(offset + n) % 5],
        actualMinutes: done ? [12, 28, 40, 55, 75][(offset + n) % 5] : undefined,
        tags: [["планирование"], ["фокус"], ["рутина"], ["важное"]][(offset + n) % 4],
        completedAt: done ? stamp(new Date(created.getTime() + (45 + (offset % 4) * 20) * 60 * 1000)) : undefined,
        history: [
          { at: stamp(created), change: "Задача создана" },
          ...(done ? [{ at: stamp(new Date(created.getTime() + 45 * 60 * 1000)), change: "Задача завершена" }] : []),
        ],
      }
      tasks.push(task)
    }
  }
  tasks.push(
    { id: id("task"), createdAt: stamp(dayAtOffset(1)), updatedAt: stamp(today), title: "Подготовить недельный обзор", status: "in_progress", priority: "high", scheduledDate: todayKey, projectId: projects[0].id, directionId: directions[0].id, estimatedMinutes: 30 },
    { id: id("task"), createdAt: stamp(dayAtOffset(2)), updatedAt: stamp(today), title: "Записаться на тренировку", status: "inbox", priority: "medium", dueDate: isoDate(dayAtOffset(-2)), projectId: projects[2].id, directionId: directions[2].id },
    { id: id("task"), createdAt: stamp(dayAtOffset(0)), updatedAt: stamp(today), title: "Разобрать новые идеи", status: "planned", priority: "low", scheduledDate: todayKey, projectId: projects[0].id, directionId: directions[0].id },
  )

  const habitLogs: HabitLog[] = []
  for (let offset = 175; offset >= 0; offset -= 1) {
    const date = dayAtOffset(offset)
    for (let h = 0; h < habits.length; h += 1) {
      if ((offset + h) % (h === 1 ? 9 : 13) === 0) continue
      const completed = (offset * 7 + h * 11) % 10 < (h === 2 ? 7 : 8)
      const value = habits[h].measurementType === "boolean"
        ? completed
        : habits[h].measurementType === "number"
          ? completed ? 6 + ((offset + h) % 4) : 3
          : completed ? 25 + ((offset * 3 + h) % 35) : 10
      habitLogs.push({
        id: id("hlog"),
        createdAt: stamp(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 21)),
        updatedAt: stamp(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 21)),
        habitId: habits[h].id,
        date: isoDate(date),
        value,
      })
    }
  }

  const entries: DailyEntry[] = []
  for (let offset = 0; offset <= 175; offset += 2 + (offset % 3)) {
    const date = dayAtOffset(offset)
    entries.push({
      id: id("entry"),
      createdAt: stamp(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 20)),
      updatedAt: stamp(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 20, 30)),
      date: isoDate(date),
      mood: 3 + ((offset * 3) % 3),
      energy: 2 + ((offset * 5) % 4),
      metrics: { stress: 2 + (offset % 4), focus: 3 + ((offset + 2) % 3) },
      notes: ["День прошёл продуктивно. Удалось закрыть несколько важных дел.", "Было много переключений, поэтому оставил часть задач на завтра.", "Спокойный день: получилось уделить время работе и себе.", "Появились новые идеи, записал их и выбрал следующий шаг."][offset % 4],
      wins: offset % 3 === 0 ? "Завершил важную задачу и не забыл про отдых." : undefined,
      lessons: offset % 4 === 0 ? "Лучше заранее выделять время на глубокую работу." : undefined,
      focus: "Главный приоритет дня — одна важная задача без лишних переключений.",
      reflection: { wentWell: "Сохранил хороший темп.", improve: "Меньше отвлекаться на мелочи.", gratitude: "За свободное время и поддержку близких." },
      tomorrowFocus: "Продвинуть основной проект хотя бы на один шаг.",
    })
  }

  const goals = [
    { title: "Выпустить стабильную версию продукта", horizon: "quarterly" as const, progress: 72, directionId: directions[0].id, projectIds: [projects[0].id], targetDate: isoDate(dayAtOffset(-35)) },
    { title: "Тренироваться не менее трёх раз в неделю", horizon: "quarterly" as const, progress: 64, directionId: directions[2].id, projectIds: [projects[2].id], targetDate: isoDate(dayAtOffset(-20)), measurementType: "quantitative" as const, targetValue: 72, currentValue: 46, unit: "тренировок" },
    { title: "Прочитать 8 книг за полгода", horizon: "monthly" as const, progress: 75, directionId: directions[3].id, projectIds: [projects[3].id], targetDate: isoDate(dayAtOffset(-10)), measurementType: "quantitative" as const, targetValue: 8, currentValue: 6, unit: "книг" },
    { title: "Наладить еженедельное планирование", horizon: "monthly" as const, progress: 100, directionId: directions[1].id, projectIds: [projects[4].id], targetDate: isoDate(dayAtOffset(25)), status: "completed" as const, outcome: "achieved" as const, actualResult: "Еженедельный обзор стал регулярной привычкой." },
    { title: "Пройти курс по аналитике", horizon: "long_term" as const, progress: 38, directionId: directions[3].id, projectIds: [projects[3].id], targetDate: isoDate(dayAtOffset(-60)) },
  ].map((goal, index) => ({
    ...goal,
    id: id("goal"),
    createdAt: stamp(dayAtOffset(160 - index * 12)),
    updatedAt: stamp(dayAtOffset(index * 4)),
    status: goal.status ?? "active" as const,
    description: "Цель с промежуточными результатами за демо-период.",
    milestones: [
      { id: id("milestone"), title: "Определить критерии результата", completed: true, completedAt: stamp(dayAtOffset(120)) },
      { id: id("milestone"), title: "Выполнить основную часть", completed: index < 2, completedAt: index < 2 ? stamp(dayAtOffset(45)) : undefined },
      { id: id("milestone"), title: "Подвести итоги", completed: false },
    ],
    history: [{ at: stamp(dayAtOffset(90)), change: "Цель пересмотрена после месячного обзора" }],
  }))

  const literature: ReadingItem[] = [
    ["Атомные привычки", "Джеймс Клир", "done", 5],
    ["Глубокая работа", "Кэл Ньюпорт", "done", 5],
    ["Думай медленно… решай быстро", "Даниэль Канеман", "reading", 4],
    ["Эссенциализм", "Грег МакKeон", "done", 4],
    ["Психология влияния", "Роберт Чалдини", "paused", 4],
    ["Сила привычки", "Чарльз Дахигг", "want", undefined],
    ["Путь к финансовой свободе", "Бодо Шефер", "reading", 3],
    ["Не заставляйте меня думать", "Стив Круг", "done", 5],
  ].map(([title, author, status, rating], index) => ({
    id: id("book"),
    createdAt: stamp(dayAtOffset(165 - index * 11)),
    updatedAt: stamp(dayAtOffset(index * 3)),
    title: String(title),
    author: String(author),
    status: status as ReadingItem["status"],
    rating: typeof rating === "number" ? rating : undefined,
    startedAt: isoDate(dayAtOffset(150 - index * 10)),
    finishedAt: status === "done" ? isoDate(dayAtOffset(115 - index * 9)) : undefined,
    notes: status === "done" ? "Основные идеи выписаны, несколько принципов применены на практике." : "Добавлено в личный список чтения.",
    tags: ["развитие", index % 2 ? "работа" : "личное"],
    directionId: directions[3].id,
  }))

  const sessions: TimeSession[] = []
  for (let offset = 175; offset >= 0; offset -= 1) {
    if (offset % 3 === 1) continue
    const date = dayAtOffset(offset, 10 + (offset % 5))
    const project = projects[offset % projects.length]
    const task = tasks.find((item) => item.projectId === project.id && item.scheduledDate === isoDate(date))
    const durationMinutes = [25, 45, 50, 60, 90][offset % 5]
    const start = new Date(date)
    const end = new Date(start.getTime() + durationMinutes * 60_000)
    sessions.push({
      id: id("session"),
      createdAt: stamp(start),
      updatedAt: stamp(end),
      kind: "focus",
      startedAt: stamp(start),
      endedAt: stamp(end),
      durationMinutes,
      projectId: project.id,
      taskId: task?.id,
      title: task?.title ?? ["Работа над проектом", "Учебный блок", "Планирование и обзор"][offset % 3],
    })
    if (offset % 7 === 0) {
      const breakStart = new Date(end.getTime() + 10 * 60_000)
      const breakEnd = new Date(breakStart.getTime() + 15 * 60_000)
      sessions.push({ id: id("session"), createdAt: stamp(breakStart), updatedAt: stamp(breakEnd), kind: "break", startedAt: stamp(breakStart), endedAt: stamp(breakEnd), durationMinutes: 15, title: "Перерыв" })
    }
  }

  const transactions: FinanceTransaction[] = []
  const incomeCategories = ["Зарплата", "Подработка", "Возврат средств", "Продажа"]
  const expenseCategories = ["Продукты", "Транспорт", "Кафе", "Подписки", "Покупки", "Здоровье", "Обучение"]
  for (let offset = 175; offset >= 0; offset -= 3) {
    const date = dayAtOffset(offset)
    const income = offset % 14 === 0
    const category = income ? incomeCategories[(offset / 14) % incomeCategories.length] : expenseCategories[offset % expenseCategories.length]
    transactions.push({
      id: id("transaction"),
      kind: income ? "income" : "expense",
      amount: income ? 1800 + (offset % 5) * 175 : 18 + (offset % 9) * 7,
      currency: "EUR",
      category,
      date: isoDate(date),
      description: income ? "Поступление за период" : "Повседневные расходы",
      projectId: income ? projects[0].id : offset % 2 ? projects[4].id : undefined,
      directionId: income ? directions[0].id : directions[1].id,
      createdAt: stamp(date),
      updatedAt: stamp(date),
    })
    if (offset % 5 === 0) {
      transactions.push({
        id: id("transaction"), kind: "expense", amount: 35 + (offset % 4) * 12, currency: "EUR",
        category: "Кафе", date: isoDate(date), description: "Кофе и обед",
        directionId: directions[1].id, createdAt: stamp(date), updatedAt: stamp(date),
      })
    }
  }

  const demoRuleId = id("rule")
  const weeklyPlans = []
  for (let offset = 175; offset >= 0; offset -= 7) {
    const date = dayAtOffset(offset)
    weeklyPlans.push({
      weekStartDate: mondayOf(date),
      focusDirectionIds: [directions[offset % directions.length].id, directions[0].id],
      priorityProjectIds: [projects[offset % projects.length].id, projects[0].id],
      mainOutcomes: ["Продвинуть главный проект", "Закрыть важные текущие задачи", "Оставить время на восстановление"],
      availableMinutesPerWeek: 1800,
      updatedAt: stamp(date),
    })
  }

  return {
    schemaVersion: 4,
    directions,
    projects,
    tasks,
    habits,
    habitLogs,
    entries,
    goals,
    literature,
    sessions,
    transactions,
    activeTimer: null,
    automationRules: [
      {
        id: id("rule"),
        name: "Помечать срочные задачи",
        enabled: true,
        trigger: "task.created",
        conditions: [{ field: "priority", operator: "is", value: "high" }],
        action: { type: "add_tag", value: "важное" },
        createdAt: stamp(dayAtOffset(140)),
        updatedAt: stamp(dayAtOffset(18)),
      },
      {
        id: id("rule"),
        name: "Добавлять срок задачам на проверку",
        enabled: true,
        trigger: "task.due_soon",
        conditions: [{ field: "tag", operator: "contains", value: "проверка" }],
        action: { type: "set_priority", value: "high" },
        daysBefore: 2,
        createdAt: stamp(dayAtOffset(95)),
        updatedAt: stamp(dayAtOffset(12)),
      },
    ],
    automationRuns: tasks.filter((task) => task.status === "done").slice(0, 18).map((task, index) => ({
      id: id("run"),
      ruleId: demoRuleId,
      taskId: task.id,
      trigger: "task.completed" as const,
      executedAt: task.completedAt ?? task.updatedAt,
      result: "success" as const,
      message: index % 2 ? "Демо-правило: задача отмечена как завершённая" : "Демо-правило: действие выполнено",
    })),
    settings: {
      ...defaultSettings(),
      initialized: true,
      displayName: "Демо-профиль",
      showAdvancedTaskTools: true,
      wellbeingMetrics: [
        { id: "stress", label: "Стресс", kind: "number", min: 1, max: 5, order: 0 },
        { id: "focus", label: "Концентрация", kind: "number", min: 1, max: 5, order: 1 },
      ],
      weeklyPlans,
    },
  }
}

export function buildSeed(): Persisted {
  const today = isoDate()
  const dirWork = id("dir")
  const dirHealth = id("dir")
  const projApp = id("proj")
  const projFit = id("proj")

  return {
    directions: [
      { id: dirWork, createdAt: today, updatedAt: today, title: "Работа", color: "accent", order: 0 },
      { id: dirHealth, createdAt: today, updatedAt: today, title: "Здоровье", color: "ok", order: 1 },
    ],
    projects: [
      { id: projApp, createdAt: today, updatedAt: today, title: "Nexora", status: "active", priority: "high", directionId: dirWork, progress: 40 },
      { id: projFit, createdAt: today, updatedAt: today, title: "Фитнес", status: "active", priority: "medium", directionId: dirHealth, progress: 20 },
    ],
    tasks: [
      { id: id("task"), createdAt: today, updatedAt: today, title: "Доделать дашборд", status: "in_progress", priority: "high", projectId: projApp, scheduledDate: today, estimatedMinutes: 45 },
      { id: id("task"), createdAt: today, updatedAt: today, title: "Написать тесты store", status: "planned", priority: "medium", projectId: projApp, scheduledDate: today },
      { id: id("task"), createdAt: today, updatedAt: today, title: "Тренировка 30 мин", status: "inbox", priority: "medium", projectId: projFit, dueDate: today },
      { id: id("task"), createdAt: today, updatedAt: today, title: "Прочитать главу книги", status: "inbox", priority: "low" },
    ],
    habits: [
      { id: id("hab"), createdAt: today, updatedAt: today, title: "Медитация", measurementType: "boolean", schedule: { days: [1,2,3,4,5,6,0] }, active: true },
      { id: id("hab"), createdAt: today, updatedAt: today, title: "Вода (стаканы)", measurementType: "number", unit: "стаканов", targetValue: 8, schedule: { days: [1,2,3,4,5,6,0] }, active: true },
      { id: id("hab"), createdAt: today, updatedAt: today, title: "Прогулка", measurementType: "duration", unit: "мин", targetValue: 30, schedule: { days: [1,2,3,4,5,6,0] }, active: true },
    ],
    habitLogs: [],
    entries: [],
    goals: [
      { id: id("goal"), createdAt: today, updatedAt: today, title: "Запустить Nexora v1", horizon: "monthly", status: "active", progress: 40 },
      { id: id("goal"), createdAt: today, updatedAt: today, title: "Бегать 5 км", horizon: "quarterly", status: "active", progress: 0 },
    ],
    literature: [],
    sessions: [],
    activeTimer: null,
    automationRules: [],
    automationRuns: [],
    settings: {
      ...defaultSettings(),
      initialized: true,
      displayName: "",
    },
  }
}
