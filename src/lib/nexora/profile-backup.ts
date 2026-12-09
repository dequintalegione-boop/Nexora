import { createNexoraBackup, serializeNexoraBackup } from "./backup"
import { useNexora } from "./store"
import { getPersistedUIState, useUI } from "./ui-store"

import type { Persisted } from "./types"

export function serializeProfileBackup(data: Persisted = useNexora.getState(), exportedAt?: string) {
  return serializeNexoraBackup(createNexoraBackup(data, getPersistedUIState(useUI.getState()), exportedAt))
}

export function downloadProfileBackup(json: string, prefix: string, createdAt = new Date().toISOString()) {
  const blob = new Blob([json], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = prefix + "-" + createdAt.slice(0, 10) + ".json"
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
