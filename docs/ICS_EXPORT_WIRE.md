# ICS export

On main:
- `src/lib/nexora/ics-export.ts` — `serializeTasksIcs`, `taskToVEvent`
- tests 6/6

Wire in settings:
```ts
import { serializeTasksIcs } from "@/lib/nexora/ics-export"
// download Blob type text/calendar, filename nexora-tasks-YYYY-MM-DD.ics
downloadIcs(serializeTasksIcs(tasks, { calendarName: settings.displayName || "Nexora" }))
```

Exports tasks with startAt / scheduledDate / dueDate. No RRULE expansion yet.
