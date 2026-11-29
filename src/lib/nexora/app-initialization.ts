import {
  createLegacyPersistedProfile,
  createLegacySettingsPatch,
  hasLegacyProfileData,
  type LegacyProfileSnapshot,
} from "./legacy-migration.ts"
import type { Persisted, Settings } from "./types.ts"

export interface AppInitializationDependencies {
  isInitialized(): boolean
  readLegacyProfile(): Promise<LegacyProfileSnapshot>
  getDefaultSettings(): Settings
  replaceAll(profile: Persisted): void
  updateSettings(patch: Partial<Settings>): void
}

/**
 * Create a single-flight app initializer.
 * Concurrent React effects share one IndexedDB read/migration. Failed attempts
 * clear the in-flight promise so the user can retry without reloading the page.
 */
export function createAppInitializer(dependencies: AppInitializationDependencies): () => Promise<void> {
  let inFlight: Promise<void> | null = null

  return () => {
    if (inFlight) return inFlight

    const attempt = Promise.resolve().then(async () => {
      if (dependencies.isInitialized()) return

      const legacy = await dependencies.readLegacyProfile()

      // Another initializer may have completed while IndexedDB was being read.
      if (dependencies.isInitialized()) return

      const defaults = dependencies.getDefaultSettings()
      if (hasLegacyProfileData(legacy)) {
        dependencies.replaceAll(createLegacyPersistedProfile(legacy, defaults))
      } else {
        dependencies.updateSettings(createLegacySettingsPatch(legacy.settings, defaults))
      }
    })

    inFlight = attempt.catch((error: unknown) => {
      inFlight = null
      throw error
    })

    return inFlight
  }
}
