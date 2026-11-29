import test from "node:test"
import assert from "node:assert/strict"
import {
  createLegacyPersistedProfile,
  createLegacySettingsPatch,
  hasLegacyProfileData,
  type LegacyProfileSnapshot,
} from "./legacy-migration.ts"
import type { Settings } from "./types.ts"

const defaults: Settings = {
  initialized: false,
  theme: "dark",
  accent: "#3ddc97",
  displayName: "",
  weekStartsOn: 1,
  widgetOrder: ["tasks"],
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

test("settings-only legacy databases are initialized and keep user preferences", () => {
  const snapshot = {
    ...emptySnapshot(),
    settings: {
      id: "settings" as const,
      theme: "light" as const,
      accentColor: "#abcdef",
      language: "ru",
      weekStartsOn: 0 as const,
    },
  }

  assert.equal(hasLegacyProfileData(snapshot), false)
  assert.deepEqual(createLegacySettingsPatch(snapshot.settings, defaults), {
    initialized: true,
    theme: "light",
    accent: "#abcdef",
    weekStartsOn: 0,
  })
})

test("empty legacy databases keep current defaults while marking initialization complete", () => {
  assert.deepEqual(createLegacySettingsPatch(undefined, defaults), {
    initialized: true,
    theme: "dark",
    accent: "#3ddc97",
    weekStartsOn: 1,
  })
})

test("legacy entities are detected and converted without mutating the source snapshot", () => {
  const snapshot = {
    ...emptySnapshot(),
    directions: [{
      id: "direction-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Работа",
      color: "warn",
    }],
    goals: [{
      id: "goal-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Цель",
      horizon: "yearly" as const,
      status: "active" as const,
    }],
    sessions: [{
      id: "session-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      startedAt: "2026-01-01T09:00:00.000Z",
      isPomodoro: true,
    }],
  }

  assert.equal(hasLegacyProfileData(snapshot), true)
  const migrated = createLegacyPersistedProfile(snapshot, defaults)

  assert.equal(migrated.schemaVersion, undefined)
  assert.equal(migrated.directions[0].color, "warn")
  assert.equal(migrated.directions[0].order, 0)
  assert.equal(migrated.goals[0].progress, 0)
  assert.equal(migrated.sessions[0].kind, "focus")
  assert.equal(migrated.settings.initialized, true)
  assert.equal(migrated.settings.calendarView, undefined)
  assert.deepEqual(migrated.literature, [])
  assert.equal(migrated.activeTimer, null)
  assert.equal(snapshot.directions[0].order, undefined)
  assert.equal(snapshot.goals[0].progress, undefined)
})

test("legacy direction colors outside the current palette fall back to the accent", () => {
  const snapshot = {
    ...emptySnapshot(),
    directions: [{
      id: "direction-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      title: "Работа",
      color: "legacy-blue",
    }],
  }

  const migrated = createLegacyPersistedProfile(snapshot, defaults)
  assert.equal(migrated.directions[0].color, "accent")
})
