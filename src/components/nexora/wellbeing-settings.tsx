import { useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import {
  DEFAULT_WELLBEING_METRICS,
  createWellbeingMetric,
  getWellbeingMetrics,
} from "@/lib/nexora/wellbeing"
import type { WellbeingMetricDefinition } from "@/lib/nexora/types"
import { Button, Card, Input } from "./ui"

export function WellbeingSettingsCard() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const metrics = getWellbeingMetrics(settings)
  const [label, setLabel] = useState("")
  const [min, setMin] = useState("1")
  const [max, setMax] = useState("10")

  const commit = (next: WellbeingMetricDefinition[]) => {
    updateSettings({
      wellbeingMetrics: next.map((m, order) => ({ ...m, order })),
    })
  }

  const add = () => {
    const name = label.trim()
    if (!name) return
    const metric = createWellbeingMetric({
      label: name,
      min: Number(min) || 1,
      max: Number(max) || 10,
      order: metrics.length,
    })
    commit([...metrics, metric])
    setLabel("")
  }

  const remove = (id: string) => {
    const target = metrics.find((m) => m.id === id)
    if (target?.legacyKey) {
      // hide legacy defaults instead of hard-delete
      const full = settings.wellbeingMetrics?.length
        ? settings.wellbeingMetrics
        : DEFAULT_WELLBEING_METRICS.map((m) => ({ ...m }))
      commit(full.map((m) => (m.id === id ? { ...m, hidden: true } : m)))
      return
    }
    commit(metrics.filter((m) => m.id !== id))
  }

  const resetDefaults = () => {
    commit(DEFAULT_WELLBEING_METRICS.map((m) => ({ ...m })))
  }

  return (
    <Card className="space-y-4 p-4 md:p-5">
      <div>
        <h2 className="text-[15px] font-medium">Показатели самочувствия</h2>
        <p className="mt-1 text-xs text-muted">
          Шкалы для ежедневника. Тип и диапазон настраиваются; данные прошлых дней сохраняются.
        </p>
      </div>
      <ul className="space-y-2">
        {metrics.map((m) => (
          <li
            key={m.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm"
          >
            <span>
              {m.label}{" "}
              <span className="text-xs text-muted">
                {m.min}–{m.max}
                {m.legacyKey ? " · встроено" : ""}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => remove(m.id)}>
              Скрыть
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="text-xs text-muted">Название</label>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Сон, стресс…" />
        </div>
        <div className="w-16">
          <label className="text-xs text-muted">Мин</label>
          <Input type="number" value={min} onChange={(e) => setMin(e.target.value)} />
        </div>
        <div className="w-16">
          <label className="text-xs text-muted">Макс</label>
          <Input type="number" value={max} onChange={(e) => setMax(e.target.value)} />
        </div>
        <Button size="sm" onClick={add}>
          Добавить
        </Button>
        <Button size="sm" variant="ghost" onClick={resetDefaults}>
          Сбросить
        </Button>
      </div>
    </Card>
  )
}
