import { useNexora } from "@/lib/nexora/store"
import {
  TASK_CSV_COLUMN_PRESETS,
  TASK_CSV_FIELD_LABELS,
  TASK_FIELDS,
} from "@/lib/nexora/task-csv"
import { Button, Card } from "./ui"

export function CsvExportSettingsCard() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const selected = new Set(settings.taskCsvExportFields ?? TASK_CSV_COLUMN_PRESETS.full)

  const toggle = (field: string) => {
    const next = new Set(selected)
    if (next.has(field)) next.delete(field)
    else next.add(field)
    // empty → full (undefined)
    const arr = TASK_FIELDS.filter((f) => next.has(f))
    updateSettings({
      taskCsvExportFields: arr.length === TASK_FIELDS.length ? undefined : arr,
    })
  }

  const applyPreset = (key: keyof typeof TASK_CSV_COLUMN_PRESETS) => {
    const preset = TASK_CSV_COLUMN_PRESETS[key]
    updateSettings({
      taskCsvExportFields: key === "full" ? undefined : [...preset],
    })
  }

  return (
    <Card className="space-y-4 p-4 md:p-5">
      <div>
        <h2 className="text-[15px] font-medium">Колонки CSV-экспорта</h2>
        <p className="mt-1 text-xs text-muted">
          Полный набор нужен для round-trip импорта. Урезанный — для таблиц и отчётов.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => applyPreset("full")}>
          Полный
        </Button>
        <Button size="sm" variant="secondary" onClick={() => applyPreset("essential")}>
          Основной
        </Button>
        <Button size="sm" variant="secondary" onClick={() => applyPreset("planning")}>
          Планирование
        </Button>
      </div>
      <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto text-xs sm:grid-cols-3">
        {TASK_FIELDS.map((field) => {
          const on = selected.has(field)
          return (
            <label key={field} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-white/[0.04]">
              <input type="checkbox" checked={on} onChange={() => toggle(field)} />
              <span className="truncate">{TASK_CSV_FIELD_LABELS[field] ?? field}</span>
            </label>
          )
        })}
      </div>
    </Card>
  )
}
