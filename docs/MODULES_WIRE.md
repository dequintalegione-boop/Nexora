# Modules (§17) — wiring notes

Already on main:
- `src/lib/nexora/modules.ts` + tests
- `src/lib/nexora/types.ts` — `NexoraModuleId`, `settings.enabledModules`
- `src/components/nexora/modules-settings.tsx`

Local / needs push with PAT (large files):
1. **settings-page.tsx** — add:
   ```ts
   import { ModulesSettingsCard } from "./modules-settings"
   ```
   and render `<ModulesSettingsCard />` near the bottom of the settings page.

2. **shell.tsx** — filter nav with:
   ```ts
   import { isPathEnabled } from "@/lib/nexora/modules"
   ```
   and `useNavItems` / `useNavGroups` filtering `ALL_ITEMS` / `GROUPS` by `isPathEnabled(settings, path)`.

Disabling a module only hides it in navigation; persisted data is never deleted.
