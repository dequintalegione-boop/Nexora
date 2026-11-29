# Kanban WIP limits

- `settings.kanbanWipLimits?: Record<string, number>`
- helpers: `isKanbanWipExceeded`, `kanbanWipRatio` in `kanban.ts`
- UI: `kanban-wip-settings.tsx`

Wire tasks kanban header:
```ts
const wipLimit = settings.kanbanWipLimits?.[column.id]
const wipOver = isKanbanWipExceeded(columnTasks.length, wipLimit)
// show `${count}/${limit}` and amber border when over
```

Timeline notes (§15.2):
- `useUI().timelineNotes` / `addTimelineNote` / `removeTimelineNote`
- pass `notes: timelineNotes` into `buildTimeline`
