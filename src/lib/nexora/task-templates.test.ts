import test from "node:test"
import assert from "node:assert/strict"
import {
  buildTaskInputFromTemplate,
  createTaskTemplateFromTask,
  exportTaskTemplatePack,
  filterTemplatesByCategory,
  listTemplateCategories,
  mergeImportedTemplates,
  parseTaskTemplatePack,
  TASK_TEMPLATE_PACK_VERSION,
} from "./task-templates.ts"
import type { Task } from "./types.ts"

const task: Task = {
  id: "task-1",
  title: "Подготовить отчёт",
  description: "Собрать цифры и оформить",
  status: "in_progress",
  priority: "high",
  createdAt: "2026-11-27T08:00:00",
  updatedAt: "2026-11-27T08:00:00",
  dueDate: "2026-12-01",
  scheduledDate: "2026-11-28",
  projectId: "project-1",
  projectIds: ["project-1", "project-2"],
  recurrenceRule: { frequency: "weekly", interval: 2, weekdays: [1, 3] },
  estimatedMinutes: 90,
  tags: ["работа", "отчёт"],
  contexts: ["офис"],
  links: [{ id: "link-1", title: "Таблица", url: "https://example.com" }],
  notes: "Важно",
}

test("creates a reusable template without transient dates or task identity", () => {
  const template = createTaskTemplateFromTask(task, "  Еженедельный отчёт  ", {
    category: "Работа",
    dueOffsetDays: 7,
    scheduledOffsetDays: 0,
  })
  assert.equal(template.name, "Еженедельный отчёт")
  assert.equal(template.title, task.title)
  assert.equal(template.category, "Работа")
  assert.equal(template.dueOffsetDays, 7)
  assert.equal(template.scheduledOffsetDays, 0)
  assert.equal(template.status, "in_progress")
  assert.equal("id" in template, false)
  assert.equal("dueDate" in template, false)
  assert.equal("scheduledDate" in template, false)
  assert.deepEqual(template.tags, task.tags)
  assert.deepEqual(template.projectIds, task.projectIds)
  assert.deepEqual(template.recurrenceRule, task.recurrenceRule)
})

test("builds a fresh task from a template with relative date offsets", () => {
  const template = {
    ...createTaskTemplateFromTask(task, "Отчёт", { dueOffsetDays: 3, scheduledOffsetDays: 1 }),
    id: "template-1",
  }
  const input = buildTaskInputFromTemplate(template, { today: "2026-11-28" })
  assert.equal(input.status, "in_progress")
  assert.equal(input.dueDate, "2026-12-01")
  assert.equal(input.scheduledDate, "2026-11-29")
  assert.deepEqual(input.projectIds, ["project-1", "project-2"])
  assert.notEqual(input.tags, template.tags)
  assert.notEqual(input.links, template.links)
  assert.notEqual(input.projectIds, template.projectIds)
  assert.notEqual(input.recurrenceRule?.weekdays, template.recurrenceRule?.weekdays)
})

test("lists and filters template categories", () => {
  const templates = [
    { id: "1", name: "A", title: "A", priority: "none" as const, category: "Работа" },
    { id: "2", name: "B", title: "B", priority: "none" as const, category: "Личное" },
    { id: "3", name: "C", title: "C", priority: "none" as const },
  ]
  assert.deepEqual(listTemplateCategories(templates), ["Личное", "Работа"])
  assert.equal(filterTemplatesByCategory(templates, "Работа").length, 1)
  assert.equal(filterTemplatesByCategory(templates, "__none__").length, 1)
  assert.equal(filterTemplatesByCategory(templates, "all").length, 3)
})

test("export/import pack round-trip", () => {
  const draft = createTaskTemplateFromTask(task, "Пакет", { category: "Работа", dueOffsetDays: 2 })
  const pack = exportTaskTemplatePack([{ ...draft, id: "t1" }])
  assert.equal(pack.format, "nexora-task-templates")
  assert.equal(pack.version, TASK_TEMPLATE_PACK_VERSION)
  const parsed = parseTaskTemplatePack(JSON.parse(JSON.stringify(pack)))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.imported.length, 1)
  assert.equal(parsed.imported[0].name, "Пакет")
  assert.equal(parsed.imported[0].category, "Работа")
  assert.equal(parsed.imported[0].dueOffsetDays, 2)
})

test("parse rejects unknown format and future version", () => {
  const bad = parseTaskTemplatePack({ format: "other", version: 1, templates: [] })
  assert.equal(bad.ok, false)
  const future = parseTaskTemplatePack({
    format: "nexora-task-templates",
    version: 99,
    templates: [{ id: "x", name: "n", title: "t", priority: "none" }],
  })
  assert.equal(future.ok, false)
})

test("mergeImportedTemplates modes", () => {
  const existing = [{ id: "a", name: "Old", title: "Old", priority: "none" as const }]
  const incoming = [
    { id: "a", name: "New", title: "New", priority: "high" as const },
    { id: "b", name: "Extra", title: "Extra", priority: "low" as const },
  ]
  const skipped = mergeImportedTemplates(existing, incoming, "skip")
  assert.equal(skipped.find((t) => t.id === "a")?.name, "Old")
  assert.equal(skipped.length, 2)
  const replaced = mergeImportedTemplates(existing, incoming, "replace")
  assert.equal(replaced.find((t) => t.id === "a")?.name, "New")
  const renamed = mergeImportedTemplates(existing, incoming, "rename")
  assert.ok(renamed.some((t) => t.id.startsWith("a_imported")))
  assert.equal(renamed.length, 3)
})
