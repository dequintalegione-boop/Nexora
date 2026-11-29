# Store patch for literature (§15.4)

`store.ts` is too large for the connector push (~54 KB). Local workspace has the full change; apply with a PAT:

```bash
# from local Nexora clone after pulling remote
# copy store.ts from the agent workspace or re-apply:
```

1. `emptyData()`: add `literature: [],`
2. Import `ReadingItem` from `./types`
3. Store methods:
   - `addLiterature`
   - `updateLiterature`
   - `removeLiterature`
4. `merge`: `literature: migrated.data.literature ?? []`

Also update `routeTree.gen.ts` / run `npm run build` so `/literature` registers, and add nav item **Библиотека** → `/literature` in `shell.tsx`.

Without store methods the Literature page will throw at runtime.
