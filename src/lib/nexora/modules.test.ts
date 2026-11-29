import test from "node:test"
import assert from "node:assert/strict"
import { isModuleEnabled, isPathEnabled, setModuleEnabled } from "./modules.ts"
import type { Settings } from "./types.ts"

const base = {
  initialized: true,
  theme: "dark",
  accent: "#7c9cff",
  displayName: "Test",
  weekStartsOn: 1,
  widgetOrder: [],
  hiddenWidgets: [],
} satisfies Settings

test("missing key means enabled", () => {
  assert.equal(isModuleEnabled(base, "tasks"), true)
  assert.equal(isPathEnabled(base, "/tasks"), true)
})

test("explicit false disables path", () => {
  const s: Settings = { ...base, enabledModules: { literature: false } }
  assert.equal(isModuleEnabled(s, "literature"), false)
  assert.equal(isPathEnabled(s, "/literature"), false)
  assert.equal(isPathEnabled(s, "/"), true)
  assert.equal(isPathEnabled(s, "/settings"), true)
})

test("setModuleEnabled merges", () => {
  const next = setModuleEnabled(base, "timer", false)
  assert.equal(next?.timer, false)
  assert.equal(isModuleEnabled({ ...base, enabledModules: next }, "timer"), false)
})
