/**
 * Optional module toggles (PRODUCT_SPECIFICATION §17).
 * Disabling a module only hides navigation/UI — data is kept.
 */
import type { NexoraModuleId, Settings } from "./types"

export const NEXORA_MODULES: Array<{
  id: NexoraModuleId
  label: string
  description: string
  /** Route path for this module. */
  path: string
}> = [
  { id: "tasks", label: "Задачи", description: "Менеджер задач и шаблоны", path: "/tasks" },
  { id: "calendar", label: "Календарь", description: "День, неделя, месяц", path: "/calendar" },
  { id: "projects", label: "Проекты", description: "Проекты и направления", path: "/projects" },
  { id: "habits", label: "Привычки", description: "Трекер привычек", path: "/habits" },
  { id: "goals", label: "Цели", description: "Горизонты и прогресс", path: "/goals" },
  { id: "literature", label: "Библиотека", description: "Книги и конспекты", path: "/literature" },
  { id: "weekly", label: "Неделя", description: "План и Weekly Review", path: "/weekly" },
  { id: "journal", label: "Ежедневник", description: "Дневные записи", path: "/journal" },
  { id: "timer", label: "Таймер", description: "Pomodoro и сессии", path: "/timer" },
  { id: "analytics", label: "Аналитика", description: "Статистика и обзоры", path: "/analytics" },
  { id: "finance", label: "Финансы", description: "Доходы, расходы и финансовая аналитика", path: "/finance" },
]

export const ALWAYS_ON_PATHS = new Set(["/", "/settings"])

const PATH_TO_MODULE: Record<string, NexoraModuleId> = Object.fromEntries(
  NEXORA_MODULES.map((m) => [m.path, m.id]),
) as Record<string, NexoraModuleId>

/** Missing key or true → enabled. Explicit false → disabled. */
export function isModuleEnabled(settings: Settings, id: NexoraModuleId): boolean {
  const flag = settings.enabledModules?.[id]
  return flag !== false
}

export function isPathEnabled(settings: Settings, path: string): boolean {
  if (ALWAYS_ON_PATHS.has(path)) return true
  const mod = PATH_TO_MODULE[path]
  if (!mod) return true
  return isModuleEnabled(settings, mod)
}

export function setModuleEnabled(
  settings: Settings,
  id: NexoraModuleId,
  enabled: boolean,
): Settings["enabledModules"] {
  return {
    ...(settings.enabledModules ?? {}),
    [id]: enabled,
  }
}

export function moduleIdForPath(path: string): NexoraModuleId | undefined {
  return PATH_TO_MODULE[path]
}
