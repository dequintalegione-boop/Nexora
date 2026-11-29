# Wellbeing metrics (§5.1)

On main:
- `src/lib/nexora/wellbeing.ts` + tests
- `types`: `WellbeingMetricDefinition`, `DailyEntry.metrics`, `settings.wellbeingMetrics`
- `wellbeing-settings.tsx` — catalog UI
- journal renders metrics dynamically

Wire in settings (large file, optional PAT):
```ts
import { WellbeingSettingsCard } from "./wellbeing-settings"
// ...
<WellbeingSettingsCard />
```

Defaults: mood + energy 1–10, synced to legacy fields. Custom scales store values in `entry.metrics[id]`.
