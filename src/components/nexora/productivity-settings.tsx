import { useNexora } from "@/lib/nexora/store"
import { DEFAULT_NEXT_ACTION_WEIGHTS, type NextActionWeights } from "@/lib/nexora/next-action"
import { Button, Card, Input } from "./ui"

const LABELS: Record<keyof typeof DEFAULT_NEXT_ACTION_WEIGHTS, string> = {
  priorityNone: "Приоритет: нет",
  priorityLow: "Приоритет: низкий",
  priorityMedium: "Приоритет: средний",
  priorityHigh: "Приоритет: высокий",
  priorityCritical: "Приоритет: критический",
  overdue: "Просрочена",
  dueToday: "Срок сегодня",
  dueSoon: "Срок скоро",
  inProgress: "В работе",
  scheduledToday: "В плане на сегодня",
  fitsTimeBox: "Укладывается во время",
  exceedsTimeBox: "Дольше доступного времени",
  lowEnergyShort: "Короткая при низкой энергии",
  lowEnergyLong: "Длинная при низкой энергии",
  staleTask: "Задача давно без обновлений",
  staleProject: "Проект давно без обновлений",
  hasEstimate: "Есть оценка длительности",
}

export function ProductivitySettingsCard() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const overrides = settings.nextActionWeights ?? {}

  const valueOf = (key: keyof typeof DEFAULT_NEXT_ACTION_WEIGHTS): number => {
    const o = overrides[key]
    if (typeof o === "number" && Number.isFinite(o)) return o
    return DEFAULT_NEXT_ACTION_WEIGHTS[key]
  }

  const setWeight = (key: keyof typeof DEFAULT_NEXT_ACTION_WEIGHTS, raw: string) => {
    const n = Number(raw)
    if (!Number.isFinite(n)) return
    updateSettings({
      nextActionWeights: {
        ...overrides,
        [key]: n,
      },
    })
  }

  const reset = () => {
    updateSettings({ nextActionWeights: undefined })
  }

  const keys = Object.keys(DEFAULT_NEXT_ACTION_WEIGHTS) as Array<keyof typeof DEFAULT_NEXT_ACTION_WEIGHTS>

  return (
    <Card className="space-y-4 p-4 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-medium">Формула «Чем заняться?»</h2>
          <p className="mt-1 text-xs text-muted">
            Веса rule-based скоринга следующей задачи. Без AI — только прозрачные правила.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={reset}>
          Сбросить
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {keys.map((key) => (
          <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-2 py-1.5">
            <label className="min-w-0 flex-1 text-xs text-white/70">{LABELS[key]}</label>
            <Input
              type="number"
              step="0.5"
              className="w-20"
              value={valueOf(key)}
              onChange={(e) => setWeight(key, e.target.value)}
            />
          </div>
        ))}
      </div>
    </Card>
  )
}

/** Resolve effective weights from settings. */
export function weightsFromSettings(
  nextActionWeights?: Partial<Record<string, number>>,
): Partial<NextActionWeights> {
  if (!nextActionWeights) return {}
  const out: Partial<NextActionWeights> = {}
  for (const key of Object.keys(DEFAULT_NEXT_ACTION_WEIGHTS) as Array<keyof NextActionWeights>) {
    const v = nextActionWeights[key]
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v
  }
  return out
}
