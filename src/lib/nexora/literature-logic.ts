/**
 * Reading list helpers (PRODUCT_SPECIFICATION §15.4).
 */
import type { ReadingItem, ReadingStatus } from "./types"

export const READING_STATUS_LABEL: Record<ReadingStatus, string> = {
  want: "В планах",
  reading: "Читаю",
  paused: "Пауза",
  done: "Прочитано",
  dropped: "Брошено",
}

export type LiteratureStats = {
  total: number
  byStatus: Record<ReadingStatus, number>
  avgRating: number | null
  doneCount: number
}

export function literatureStats(items: ReadingItem[]): LiteratureStats {
  const active = items.filter((i) => !i.archived)
  const byStatus: Record<ReadingStatus, number> = {
    want: 0,
    reading: 0,
    paused: 0,
    done: 0,
    dropped: 0,
  }
  let ratingSum = 0
  let ratingN = 0
  for (const item of active) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1
    if (typeof item.rating === "number" && item.rating >= 1) {
      ratingSum += item.rating
      ratingN += 1
    }
  }
  return {
    total: active.length,
    byStatus,
    avgRating: ratingN ? Math.round((ratingSum / ratingN) * 10) / 10 : null,
    doneCount: byStatus.done,
  }
}

export function filterLiterature(
  items: ReadingItem[],
  status?: ReadingStatus | "all",
): ReadingItem[] {
  return items
    .filter((i) => !i.archived)
    .filter((i) => !status || status === "all" || i.status === status)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
