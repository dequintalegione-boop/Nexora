/**
 * Configurable wellbeing metrics (PRODUCT_SPECIFICATION §5.1).
 */
import type { DailyEntry, Settings, WellbeingMetricDefinition } from "./types"

export const DEFAULT_WELLBEING_METRICS: WellbeingMetricDefinition[] = [
  {
    id: "mood",
    label: "Настроение",
    kind: "number",
    min: 0,
    max: 10,
    order: 0,
    legacyKey: "mood",
  },
  {
    id: "energy",
    label: "Энергия",
    kind: "number",
    min: 0,
    max: 10,
    order: 1,
    legacyKey: "energy",
  },
]

export function getWellbeingMetrics(settings: Settings): WellbeingMetricDefinition[] {
  const list = settings.wellbeingMetrics
  if (!list || list.length === 0) return DEFAULT_WELLBEING_METRICS.map((m) => ({ ...m }))
  return [...list]
    .filter((m) => !m.hidden)
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "ru"))
}

export function readMetricValue(entry: DailyEntry | undefined, metric: WellbeingMetricDefinition): number | undefined {
  if (!entry) return undefined
  const fromMap = entry.metrics?.[metric.id]
  if (typeof fromMap === "number" && Number.isFinite(fromMap)) return fromMap
  if (metric.legacyKey === "mood" && typeof entry.mood === "number") return entry.mood
  if (metric.legacyKey === "energy" && typeof entry.energy === "number") return entry.energy
  return undefined
}

export function clampMetric(value: number, metric: WellbeingMetricDefinition): number {
  return Math.min(metric.max, Math.max(metric.min, value))
}

/**
 * Build a patch for upsertEntry from metric id → string/number inputs.
 * Keeps legacy mood/energy fields in sync when legacyKey is set.
 */
export function buildMetricsPatch(
  metrics: WellbeingMetricDefinition[],
  values: Record<string, string>,
): Partial<DailyEntry> {
  const map: Record<string, number> = {}
  let mood: number | undefined
  let energy: number | undefined

  for (const metric of metrics) {
    const raw = values[metric.id]?.trim()
    if (!raw) continue
    const n = Number(raw)
    if (!Number.isFinite(n)) continue
    const clamped = metric.legacyKey === "mood" || metric.legacyKey === "energy"\n      ? Math.min(10, Math.max(0, n))\n      : clampMetric(n, metric)
    map[metric.id] = clamped
    if (metric.legacyKey === "mood") mood = clamped
    if (metric.legacyKey === "energy") energy = clamped
  }

  const patch: Partial<DailyEntry> = {}
  if (Object.keys(map).length) patch.metrics = map
  if (mood !== undefined) patch.mood = mood
  if (energy !== undefined) patch.energy = energy
  return patch
}

export function createWellbeingMetric(input: {
  label: string
  min?: number
  max?: number
  order?: number
}): WellbeingMetricDefinition {
  const id = `metric_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  return {
    id,
    label: input.label.trim() || "Показатель",
    kind: "number",
    min: input.min ?? 1,
    max: input.max ?? 10,
    order: input.order ?? 100,
  }
}
