# CSV export columns

On main after this series:
- `csv-export-settings.tsx` — presets full / essential / planning + checkboxes
- `task-csv.ts` — `serializeTasksCsv(tasks, { columns })`, `TASK_CSV_COLUMN_PRESETS`, exported `TASK_FIELDS`
- `settings.taskCsvExportFields`

Wire export call:
```ts
serializeTasksCsv(tasks, { columns: settings.taskCsvExportFields })
```

XLSX still out of scope (library + size).
