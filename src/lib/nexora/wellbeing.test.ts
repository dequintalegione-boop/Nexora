import test from "node:test"
import assert from "node:assert/strict"
import {
  buildMetricsPatch,
  clampMetric,
  createWellbeingMetric,
  getWellbeingMetrics,
  readMetricValue,
  DEFAULT_WELLBEING_METRICS,
} from "./wellbeing.ts"
import type { DailyEntry, Settings } from "./types.ts"

const settings = {
  initialized: true,
  theme: "dark",
  accent: "#fff",
  displayName: "T",
  weekStartsOn: 1,
  widgetOrder: [],
  hiddenWidgets: [],
} satisfies Settings

test("defaults when catalog empty", () => {
  const list = getWellbeingMetrics(settings)
  assert.equal(list.length, 2)
  assert.equal(list[0]!.id, "mood")
})

test("readMetricValue prefers metrics map then legacy", () => {
  const entry: DailyEntry = {
    id: "e",
    createdAt: "",
    updatedAt: "",
    date: "2026-11-29",
    mood: 5,
    metrics: { mood: 8, custom: 3 },
  }
  const mood = DEFAULT_WELLBEING_METRICS[0]!
  assert.equal(readMetricValue(entry, mood), 8)
  const custom = createWellbeingMetric({ label: "Сон" })
  custom.id = "custom"
  assert.equal(readMetricValue(entry, custom), 3)
})

test("buildMetricsPatch syncs legacy keys", () => {
  const patch = buildMetricsPatch(DEFAULT_WELLBEING_METRICS, { mood: "9", energy: "4" })
  assert.equal(patch.mood, 9)
  assert.equal(patch.energy, 4)
  assert.equal(patch.metrics?.mood, 9)
})

test("clampMetric", () => {
  const m = DEFAULT_WELLBEING_METRICS[0]!
  assert.equal(clampMetric(0, m), 0)
  assert.equal(clampMetric(-99, m), 0)
  assert.equal(clampMetric(99, m), 10)
})
