import { useNexora } from "@/lib/nexora/store"
import { getActiveTaskStatuses } from "@/lib/nexora/copy"
import { Button, Card, Input } from "./ui"

export function KanbanWipSettingsCard() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const statuses = getActiveTaskStatuses(settings)
  const limits = settings.kanbanWipLimits ?? {}

  const setLimit = (columnId: string, raw: string) => {
    const n = raw.trim() === "" ? undefined : Number(raw)
    const next = { ...limits }
    if (n === undefined || !Number.isFinite(n) || n <= 0) {
      delete next[columnId]
    } else {
      next[columnId] = Math.floor(n)
    }
    updateSettings({
      kanbanWipLimits: Object.keys(next).length ? next : undefined,
    })
  }

  const clearAll = () => updateSettings({ kanbanWipLimits: undefined })

  return (
    <Card className="space-y-4 p-4 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-medium">WIP-лимиты Kanban</h2>
          <p className="mt-1 text-xs text-muted">
            Максимум задач в колонке статуса. Пусто или 0 — без ограничения. Превышение подсвечивается на доске.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={clearAll}>
          Сбросить
        </Button>
      </div>
      <ul className="space-y-2">
        {statuses.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate">{s.label}</span>
            <Input
              type="number"
              min={0}
              className="w-24"
              placeholder="∞"
              value={limits[s.id] ?? ""}
              onChange={(e) => setLimit(s.id, e.target.value)}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}
