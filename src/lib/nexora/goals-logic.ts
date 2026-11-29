/**
 * Goal helpers (PRODUCT_SPECIFICATION §9).
 * Overdue goals keep factual outcome — never auto-marked achieved.
 */
import type { Goal, HistoryNote, Horizon } from "./types"

export const HORIZON_LABEL: Record<Horizon, string> = {
  daily: "День",
  weekly: "Неделя",
  monthly: "Месяц",
  quarterly: "Квартал",
  yearly: "Год",
  long_term: "Долгосрок",
}

export const OUTCOME_LABEL: Record<NonNullable<Goal["outcome"]>, string> = {
  achieved: "Достигнута",
  partial: "Частично",
  missed: "Не достигнута",
  abandoned: "Отказались",
}

/** Active goal past targetDate is overdue — status stays active until user decides. */
export function isGoalOverdue(goal: Goal, today: string): boolean {
  if (goal.archived || goal.status !== "active") return false
  if (!goal.targetDate) return false
  return goal.targetDate.slice(0, 10) < today.slice(0, 10)
}

export function groupGoalsByHorizon(goals: Goal[]): Array<{ horizon: Horizon; goals: Goal[] }> {
  const order: Horizon[] = ["daily", "weekly", "monthly", "quarterly", "yearly", "long_term"]
  const map = new Map<Horizon, Goal[]>()
  for (const h of order) map.set(h, [])
  for (const g of goals) {
    if (g.archived) continue
    const list = map.get(g.horizon) ?? []
    list.push(g)
    map.set(g.horizon, list)
  }
  return order
    .map((horizon) => ({ horizon, goals: map.get(horizon) ?? [] }))
    .filter((g) => g.goals.length > 0)
}

/** Suggested outcome when user closes a goal without explicit choice. */
export function defaultOutcomeForClose(
  goal: Goal,
  nextStatus: "completed" | "abandoned",
  today: string,
): NonNullable<Goal["outcome"]> {
  if (nextStatus === "abandoned") return "abandoned"
  const progress = getGoalProgress(goal)
  if (progress >= 100) return "achieved"
  if (progress > 0) return "partial"
  if (isGoalOverdue(goal, today)) return "missed"
  return progress >= 80 ? "achieved" : "partial"
}

/**
 * Quantitative goals derive progress from current/target values.
 * Qualitative goals keep their manually adjusted percentage.
 */
export function getGoalProgress(
  goal: Pick<Goal, "progress" | "measurementType" | "targetValue" | "currentValue">,
): number {
  if (
    goal.measurementType === "quantitative" &&
    typeof goal.targetValue === "number" &&
    Number.isFinite(goal.targetValue) &&
    goal.targetValue > 0
  ) {
    const current = typeof goal.currentValue === "number" && Number.isFinite(goal.currentValue)
      ? Math.max(0, goal.currentValue)
      : 0
    return clampProgress((current / goal.targetValue) * 100)
  }
  return clampProgress(goal.progress)
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}


/**
 * Append a goal history event. Repeated progress changes within a short drag
 * are coalesced so a slider interaction does not flood the history.
 */
export function appendGoalHistory(
  history: HistoryNote[] | undefined,
  at: string,
  change: string,
  limit = 100,
): HistoryNote[] {
  const max = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 100
  const entries = [...(history ?? [])]
  const last = entries[entries.length - 1]
  const elapsed = last ? Date.parse(at) - Date.parse(last.at) : Number.POSITIVE_INFINITY

  if (change === "Изменено: прогресс" && last?.change === change && Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 2_000) {
    entries[entries.length - 1] = { at, change }
    return entries.slice(-max)
  }

  return [...entries, { at, change }].slice(-max)
}
