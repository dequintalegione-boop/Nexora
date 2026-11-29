import test from "node:test"
import assert from "node:assert/strict"
import { createAppInitializer } from "./app-initialization.ts"
import type { LegacyProfileSnapshot } from "./legacy-migration.ts"
import type { Persisted, Settings } from "./types.ts"

const defaults: Settings = {
  initialized: false,
  theme: "dark",
  accent: "#3ddc97",
  displayName: "",
  weekStartsOn: 1,
  widgetOrder: [],
  hiddenWidgets: [],
}

function emptySnapshot(): LegacyProfileSnapshot {
  return {
    tasks: [],
    projects: [],
    directions: [],
    habits: [],
    habitLogs: [],
    entries: [],
    goals: [],
    sessions: [],
  }
}

test("concurrent initialization requests share one legacy database read", async () => {
  let reads = 0
  let initialized = false
  let resolveRead!: (value: LegacyProfileSnapshot) => void
  const readPromise = new Promise<LegacyProfileSnapshot>((resolve) => {
    resolveRead = resolve
  })

  const initialize = createAppInitializer({
    isInitialized: () => initialized,
    readLegacyProfile: () => {
      reads += 1
      return readPromise
    },
    getDefaultSettings: () => defaults,
    replaceAll: () => { initialized = true },
    updateSettings: () => { initialized = true },
  })

  const first = initialize()
  const second = initialize()
  assert.equal(first, second)
  await Promise.resolve()
  assert.equal(reads, 1)

  resolveRead(emptySnapshot())
  await Promise.all([first, second])
  assert.equal(initialized, true)
  assert.equal(reads, 1)
})

test("failed initialization can be retried", async () => {
  let reads = 0
  let initialized = false
  const initialize = createAppInitializer({
    isInitialized: () => initialized,
    readLegacyProfile: async () => {
      reads += 1
      if (reads === 1) throw new Error("IndexedDB unavailable")
      return emptySnapshot()
    },
    getDefaultSettings: () => defaults,
    replaceAll: () => { initialized = true },
    updateSettings: () => { initialized = true },
  })

  await assert.rejects(initialize(), /IndexedDB unavailable/)
  await initialize()
  assert.equal(reads, 2)
  assert.equal(initialized, true)
})

test("a profile initialized while legacy reads are pending is not overwritten", async () => {
  let initialized = false
  let replaced = false
  let resolveRead!: (value: LegacyProfileSnapshot) => void
  const readPromise = new Promise<LegacyProfileSnapshot>((resolve) => {
    resolveRead = resolve
  })

  const initialize = createAppInitializer({
    isInitialized: () => initialized,
    readLegacyProfile: () => readPromise,
    getDefaultSettings: () => defaults,
    replaceAll: (_profile: Persisted) => { replaced = true },
    updateSettings: () => { replaced = true },
  })

  const pending = initialize()
  await Promise.resolve()
  initialized = true
  resolveRead({
    ...emptySnapshot(),
    tasks: [{
      id: "legacy-task",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Старая задача",
      status: "inbox",
      priority: "none",
    }],
  })
  await pending

  assert.equal(replaced, false)
})

test("settings-only legacy profile keeps its theme and week start", async () => {
  let patch: Partial<Settings> | undefined
  const initialize = createAppInitializer({
    isInitialized: () => false,
    readLegacyProfile: async () => ({
      ...emptySnapshot(),
      settings: {
        id: "settings",
        theme: "light",
        accentColor: "#123456",
        language: "ru",
        weekStartsOn: 0,
      },
    }),
    getDefaultSettings: () => defaults,
    replaceAll: () => assert.fail("settings-only profile must not replace the data profile"),
    updateSettings: (value) => { patch = value },
  })

  await initialize()
  assert.deepEqual(patch, {
    initialized: true,
    theme: "light",
    accent: "#123456",
    weekStartsOn: 0,
  })
})
