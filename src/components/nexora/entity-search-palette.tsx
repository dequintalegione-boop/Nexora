/**
 * Entity-aware search palette (PRODUCT_SPECIFICATION §16).
 * Can replace or complement the shell navigation palette.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import { globalSearch, SEARCH_KIND_LABEL, type SearchHit } from "@/lib/nexora/global-search"
import { cn } from "@/lib/cn"
import { IconSearch } from "./icons"

type Props = {
  open: boolean
  onClose: () => void
}

export function EntitySearchPalette({ open, onClose }: Props) {
  const navigate = useNavigate()
  const setTaskId = useUI((s) => s.setTaskId)
  const tasks = useNexora((s) => s.tasks)
  const projects = useNexora((s) => s.projects)
  const goals = useNexora((s) => s.goals)
  const habits = useNexora((s) => s.habits)
  const directions = useNexora((s) => s.directions)
  const entries = useNexora((s) => s.entries)
  const literature = useNexora((s) => s.literature ?? [])
  const addTask = useNexora((s) => s.addTask)

  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery("")
    setIndex(0)
    const t = window.setTimeout(() => inputRef.current?.focus(), 30)
    return () => window.clearTimeout(t)
  }, [open])

  const hits = useMemo(
    () =>
      globalSearch(query, {
        tasks,
        projects,
        goals,
        habits,
        directions,
        entries,
        literature,
      }),
    [query, tasks, projects, goals, habits, directions, entries, literature],
  )

  type Row = { id: string; label: string; hint?: string; run: () => void }
  const rows = useMemo(() => {
    const list: Row[] = []
    const q = query.trim()
    if (q) {
      list.push({
        id: "create",
        label: `Создать задачу «${q}»`,
        hint: "Входящие",
        run: () => {
          const id = addTask({ title: q, status: "inbox", priority: "none" })
          void navigate({ to: "/tasks" })
          setTaskId(id)
        },
      })
    }
    for (const hit of hits) {
      list.push({
        id: `${hit.kind}:${hit.id}`,
        label: hit.title,
        hint: [SEARCH_KIND_LABEL[hit.kind], hit.subtitle].filter(Boolean).join(" · "),
        run: () => {
          if (hit.kind === "task") {
            void navigate({ to: "/tasks" })
            setTaskId(hit.id)
            return
          }
          if (hit.href) void navigate({ to: hit.href as "/" })
        },
      })
    }
    return list
  }, [query, hits, addTask, navigate, setTaskId])

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, rows.length - 1)))
  }, [rows.length])

  if (!open) return null

  const run = (row: Row | undefined) => {
    if (!row) return
    onClose()
    row.run()
  }

  return (
    <div
      className="animate-fade fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Глобальный поиск"
    >
      <button type="button" aria-label="Закрыть" className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-panel animate-scale relative w-full max-w-[560px] overflow-hidden rounded-[1.5rem]">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <IconSearch className="shrink-0 text-white/40" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setIndex((i) => (rows.length ? (i + 1) % rows.length : 0))
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setIndex((i) => (rows.length ? (i - 1 + rows.length) % rows.length : 0))
              } else if (e.key === "Enter") {
                e.preventDefault()
                run(rows[index])
              } else if (e.key === "Escape") {
                onClose()
              }
            }}
            placeholder="Поиск по задачам, проектам, целям, книгам…"
            className="w-full bg-transparent text-[15px] text-white outline-none placeholder:text-white/30"
          />
          <span className="kbd">Esc</span>
        </div>
        <ul className="max-h-[340px] overflow-y-auto p-2">
          {rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Ничего не найдено</li>}
          {rows.map((row, i) => (
            <li key={row.id}>
              <button
                type="button"
                onMouseEnter={() => setIndex(i)}
                onClick={() => run(row)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                  i === index ? "bg-white/[0.07] text-white" : "text-white/65",
                )}
              >
                <span className="truncate">{row.label}</span>
                {row.hint && <span className="shrink-0 text-xs text-white/35">{row.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// silence unused type export path for consumers
export type { SearchHit }
