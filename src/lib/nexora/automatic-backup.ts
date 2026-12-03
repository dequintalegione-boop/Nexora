import { useNexora } from "./store"
import { useUI } from "./ui-store"
import { createNexoraBackup, serializeNexoraBackup } from "./backup"
import type { Persisted } from "./types"

const STORAGE_KEY = "nexora.automatic-backups.v1"
const MAX_RETENTION = 20
const DEFAULT_RETENTION = 5

export type AutomaticBackupRecord = {
  id: string
  createdAt: string
  json: string
}

function safeRetention(value: number | undefined): number {
  return Math.min(MAX_RETENTION, Math.max(1, Math.floor(value ?? DEFAULT_RETENTION)))
}

export function getAutomaticBackupRecords(): AutomaticBackupRecord[] {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (!value) return []
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((record): record is AutomaticBackupRecord =>
      typeof record?.id === "string" && typeof record?.createdAt === "string" && typeof record?.json === "string",
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch {
    return []
  }
}

function saveRecords(records: AutomaticBackupRecord[], retention: number): AutomaticBackupRecord[] {
  const limited = records.slice(0, safeRetention(retention))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(limited))
  return limited
}

export function clearAutomaticBackups(): void {
  localStorage.removeItem(STORAGE_KEY)
  window.dispatchEvent(new Event("nexora:automatic-backups-changed"))
}

export function trimAutomaticBackups(retention?: number): AutomaticBackupRecord[] {
  const setting = useNexora.getState().settings.automaticBackupRetention
  const limit = safeRetention(retention ?? setting)
  return saveRecords(getAutomaticBackupRecords(), limit)
}

function serializeProfile(data: Persisted): string {
  const ui = useUI.getState()
  return serializeNexoraBackup(createNexoraBackup(data, {
    savedTaskViews: ui.savedTaskViews,
    taskTableColumns: ui.taskTableColumns,
    kanbanGroupBy: ui.kanbanGroupBy,
    taskTemplates: ui.taskTemplates,
  }))
}

export function createAutomaticBackup(): AutomaticBackupRecord[] {
  const state = useNexora.getState()
  const createdAt = new Date().toISOString()
  const retention = safeRetention(state.settings.automaticBackupRetention)
  const data: Persisted = {
    ...state,
    settings: { ...state.settings, lastSuccessfulBackupAt: createdAt },
  }
  const json = serializeProfile(data)
  const record: AutomaticBackupRecord = {
    id: createdAt + "-" + Math.random().toString(36).slice(2, 8),
    createdAt,
    json,
  }
  const saved = saveRecords([record, ...getAutomaticBackupRecords()], retention)
  useNexora.getState().updateSettings({ lastSuccessfulBackupAt: createdAt })
  return saved
}

function periodHasElapsed(last: string | undefined, interval: "daily" | "weekly" | "monthly"): boolean {
  if (!last || !Number.isFinite(Date.parse(last))) return true
  const previous = new Date(last)
  const now = new Date()
  if (interval === "daily") return now.getTime() - previous.getTime() >= 24 * 60 * 60 * 1000
  if (interval === "weekly") return now.getTime() - previous.getTime() >= 7 * 24 * 60 * 60 * 1000
  const next = new Date(previous)
  const dayOfMonth = next.getDate()
  next.setDate(1)
  next.setMonth(next.getMonth() + 1)
  const lastDayOfMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(dayOfMonth, lastDayOfMonth))
  return now.getTime() >= next.getTime()
}

export async function runAutomaticBackupIfDue(): Promise<void> {
  const settings = useNexora.getState().settings
  trimAutomaticBackups(safeRetention(settings.automaticBackupRetention))
  if (settings.automaticBackupsEnabled === false) return
  const interval = settings.automaticBackupInterval ?? "daily"
  const records = getAutomaticBackupRecords()
  const last = settings.lastSuccessfulBackupAt ?? records[0]?.createdAt
  if (periodHasElapsed(last, interval)) createAutomaticBackup()
}
