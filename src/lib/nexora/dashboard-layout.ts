/**
 * Dashboard layout helpers.
 *
 * The order is kept as stable widget IDs so saved layouts and older profiles
 * remain compatible when new widgets are added.
 */
export function normalizeDashboardWidgetOrder(
  order: readonly string[] | null | undefined,
  availableIds: readonly string[],
): string[] {
  const available = new Set(availableIds)
  const seen = new Set<string>()
  const normalized: string[] = []

  for (const id of order ?? []) {
    if (available.has(id) && !seen.has(id)) {
      normalized.push(id)
      seen.add(id)
    }
  }

  for (const id of availableIds) {
    if (!seen.has(id)) {
      normalized.push(id)
      seen.add(id)
    }
  }

  return normalized
}

/** Move sourceId immediately before targetId without mutating the input. */
export function moveDashboardWidget(
  order: readonly string[],
  sourceId: string,
  targetId: string,
): string[] {
  const sourceIndex = order.indexOf(sourceId)
  const targetIndex = order.indexOf(targetId)
  if (sourceIndex < 0 || targetIndex < 0 || sourceId === targetId) return [...order]

  const next = [...order]
  next.splice(sourceIndex, 1)
  const insertionIndex = next.indexOf(targetId)
  if (insertionIndex < 0) return [...order]
  next.splice(insertionIndex, 0, sourceId)
  return next
}
