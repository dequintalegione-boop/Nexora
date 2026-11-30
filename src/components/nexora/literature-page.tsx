import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import {
  READING_STATUS_LABEL,
  filterLiterature,
  literatureStats,
} from "@/lib/nexora/literature-logic"
import type { ReadingStatus } from "@/lib/nexora/types"
import { Button, Card, Input, Select } from "./ui"

export function LiteraturePage() {
  const literature = useNexora((s) => s.literature ?? [])
  const addLiterature = useNexora((s) => s.addLiterature)
  const updateLiterature = useNexora((s) => s.updateLiterature)
  const removeLiterature = useNexora((s) => s.removeLiterature)

  const [title, setTitle] = useState("")
  const [author, setAuthor] = useState("")
  const [filter, setFilter] = useState<ReadingStatus | "all">("all")

  const stats = useMemo(() => literatureStats(literature), [literature])
  const items = useMemo(() => filterLiterature(literature, filter), [literature, filter])

  const handleAdd = () => {
    if (!title.trim()) return
    addLiterature({ title: title.trim(), author: author.trim() || undefined, status: "want" })
    setTitle("")
    setAuthor("")
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Библиотека</h1>
          <p className="mt-1 text-sm text-muted">
            Литература и конспекты · {stats.doneCount} прочитано · всего {stats.total}
            {stats.avgRating != null ? ` · ★ ${stats.avgRating}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Название..."
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Автор..." />
          <Button onClick={handleAdd}>Добавить</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`rounded-full border px-3 py-1 text-xs ${filter === "all" ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-white/15 text-white/50"}`}
        >
          Все ({stats.total})
        </button>
        {(Object.keys(READING_STATUS_LABEL) as ReadingStatus[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilter(st)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === st ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-white/15 text-white/50"}`}
          >
            {READING_STATUS_LABEL[st]} ({stats.byStatus[st]})
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((book) => (
          <Card key={book.id} className="space-y-3 p-4">
            <div>
              <div className="font-medium">{book.title}</div>
              {book.author && <p className="text-xs text-muted">{book.author}</p>}
            </div>
            <Select
              value={book.status}
              onChange={(e) => {
                const status = e.target.value as ReadingStatus
                const patch: Parameters<typeof updateLiterature>[1] = { status }
                if (status === "reading" && !book.startedAt) {
                  patch.startedAt = new Date().toISOString().slice(0, 10)
                }
                if (status === "done") {
                  patch.finishedAt = new Date().toISOString().slice(0, 10)
                }
                updateLiterature(book.id, patch)
              }}
            >
              {(Object.keys(READING_STATUS_LABEL) as ReadingStatus[]).map((st) => (
                <option key={st} value={st}>
                  {READING_STATUS_LABEL[st]}
                </option>
              ))}
            </Select>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Оценка</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`text-sm ${book.rating && book.rating >= n ? "text-amber-300" : "text-white/25"}`}
                  onClick={() => updateLiterature(book.id, { rating: n })}
                >
                  ★
                </button>
              ))}
            </div>
            <Input
              placeholder="Заметка / ссылка на конспект..."
              defaultValue={book.notes ?? book.notesUrl ?? ""}
              onBlur={(e) => {
                const v = e.target.value.trim()
                if (v.startsWith("http")) updateLiterature(book.id, { notesUrl: v, notes: book.notes })
                else updateLiterature(book.id, { notes: v || undefined })
              }}
            />
            {book.notesUrl && (
              <a href={book.notesUrl} target="_blank" rel="noreferrer" className="text-xs text-[var(--color-accent)] underline">
                Открыть конспект
              </a>
            )}
            <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Удалить книгу «${book.title}» из списка?`)) removeLiterature(book.id) }}>
              Удалить
            </Button>
          </Card>
        ))}
      </div>

      {items.length === 0 && <Card className="p-8 text-center text-muted">Список пуст</Card>}
    </div>
  )
}
