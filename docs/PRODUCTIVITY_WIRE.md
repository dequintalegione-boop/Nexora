# Productivity formula (§10 / §17)

On main:
- `productivity-settings.tsx` — weight editor + `weightsFromSettings`
- Settings field: `settings.nextActionWeights`

Wire:
1. settings-page: `<ProductivitySettingsCard />`
2. dashboard / next-action callers:
```ts
import { weightsFromSettings } from "./productivity-settings"
pickNextAction(tasks, today, {
  weights: weightsFromSettings(settings.nextActionWeights),
  // ...
})
```

Defaults live in `DEFAULT_NEXT_ACTION_WEIGHTS` (`next-action.ts`).
