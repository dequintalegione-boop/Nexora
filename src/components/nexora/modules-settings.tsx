import { useNexora } from "@/lib/nexora/store"
import { NEXORA_MODULES, isModuleEnabled, setModuleEnabled } from "@/lib/nexora/modules"
import type { NexoraModuleId } from "@/lib/nexora/types"
import { Card } from "./ui"

export function ModulesSettingsCard() {
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)

  const toggle = (id: NexoraModuleId, enabled: boolean) => {
    updateSettings({ enabledModules: setModuleEnabled(settings, id, enabled) })
  }

  return (
    <Card className="space-y-4 p-4 md:p-5">
      <div>
        <h2 className="text-[15px] font-medium">Модули</h2>
        <p className="mt-1 text-xs text-muted">
          Отключение скрывает раздел в меню. Данные не удаляются и снова появятся после включения.
        </p>
      </div>
      <ul className="space-y-2">
        {NEXORA_MODULES.map((mod) => {
          const on = isModuleEnabled(settings, mod.id)
          return (
            <li
              key={mod.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">{mod.label}</p>
                <p className="text-xs text-muted">{mod.description}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => toggle(mod.id, !on)}
                className={
                  "relative h-6 w-11 shrink-0 rounded-full transition-colors " +
                  (on ? "bg-emerald-500/80" : "bg-white/15")
                }
              >
                <span
                  className={
                    "absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform " +
                    (on ? "left-5" : "left-0.5")
                  }
                />
              </button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
