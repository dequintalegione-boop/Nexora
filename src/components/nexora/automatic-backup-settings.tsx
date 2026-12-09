import { useEffect, useState } from "react"
import { Button, Card, Select } from "./ui"
import { downloadProfileBackup } from "@/lib/nexora/profile-backup"
import { useNexora } from "@/lib/nexora/store"
import {
  createAutomaticBackup,
  getAutomaticBackupRecords,
  trimAutomaticBackups,
  type AutomaticBackupRecord,
} from "@/lib/nexora/automatic-backup"

const INTERVALS = [
  ["daily", "Каждый день"],
  ["weekly", "Каждую неделю"],
  ["monthly", "Каждый месяц"],
] as const

export function AutomaticBackupSettingsCard() {
  const settings = useNexora((state) => state.settings)
  const [records, setRecords] = useState<AutomaticBackupRecord[]>(() => getAutomaticBackupRecords())
  const [message, setMessage] = useState("")

  useEffect(() => {
    const refresh = () => setRecords(getAutomaticBackupRecords())
    window.addEventListener("nexora:automatic-backups-changed", refresh)
    return () => window.removeEventListener("nexora:automatic-backups-changed", refresh)
  }, [])
  const [busy, setBusy] = useState(false)
  const enabled = settings.automaticBackupsEnabled ?? true
  const retention = Math.min(20, Math.max(1, settings.automaticBackupRetention ?? 5))
  const interval = settings.automaticBackupInterval ?? "daily"

  const updateRetention = (value: string) => {
    const next = Math.min(20, Math.max(1, Number(value) || 5))
    useNexora.getState().updateSettings({ automaticBackupRetention: next })
    setRecords(trimAutomaticBackups(next))
  }

  const createNow = async () => {
    setBusy(true)
    setMessage("")
    try {
      const next = await createAutomaticBackup()
      setRecords(next)
      setMessage("Резервная копия создана и сохранена в браузере.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось создать резервную копию.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="font-medium">Автоматическое резервное копирование</h2>
        <p className="mt-1 text-xs text-muted">
          Полный снимок профиля хранится в localStorage этого браузера. Копии доступны только на этом устройстве.
        </p>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            useNexora.getState().updateSettings({ automaticBackupsEnabled: event.target.checked })
            setRecords(trimAutomaticBackups(retention))
          }}
        />
        Включить автокопирование
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-muted">Период</span>
          <Select
            value={interval}
            onChange={(event) => useNexora.getState().updateSettings({
              automaticBackupInterval: event.target.value as "daily" | "weekly" | "monthly",
            })}
          >
            {INTERVALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted">Хранить копий (1–20)</span>
          <Select value={String(retention)} onChange={(event) => updateRetention(event.target.value)}>
            {Array.from({ length: 20 }, (_, index) => index + 1).map((count) =>
              <option key={count} value={count}>{count}</option>,
            )}
          </Select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void createNow()} disabled={busy}>
          {busy ? "Создаю копию…" : "Создать копию сейчас"}
        </Button>
        <span className="text-xs text-muted">
          Последняя копия: {settings.lastSuccessfulBackupAt
            ? new Date(settings.lastSuccessfulBackupAt).toLocaleString()
            : records[0] ? new Date(records[0].createdAt).toLocaleString() : "ещё не создавалась"}
        </span>
      </div>
      {message && <p role="status" className="text-xs text-muted">{message}</p>}
      <p className="text-xs text-muted">Сохранено копий: {records.length} из {retention}</p>
      {records.length > 0 && (
        <ul className="space-y-2">
          {records.map((record) => (
            <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString()}</time>
              <Button size="sm" variant="secondary" onClick={() => downloadProfileBackup(record.json, "nexora-auto-backup", record.createdAt)}>
                Скачать JSON
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
