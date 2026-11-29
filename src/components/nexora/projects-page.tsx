import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { listProjectsNeedingAttention } from "@/lib/nexora/projects-logic"
import { buildDirectionActivity, DIRECTION_COLORS } from "@/lib/nexora/directions-logic"
import type { DirectionColor, ProjectStatus } from "@/lib/nexora/types"
import { Button, Card, Input, Badge, Select, Meter } from "./ui"

const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: "Активный",
  on_hold: "На паузе",
  completed: "Завершён",
  cancelled: "Отменён",
}

const KIND_BADGE: Record<string, string> = {
  stale: "Без движения",
  on_hold: "На паузе",
  no_open_tasks: "Без задач",
}

export function ProjectsPage() {
  const projects = useNexora((s) => s.projects)
  const tasks = useNexora((s) => s.tasks)
  const directions = useNexora((s) => s.directions)
  const addProject = useNexora((s) => s.addProject)
  const updateProject = useNexora((s) => s.updateProject)
  const addDirection = useNexora((s) => s.addDirection)
  const updateDirection = useNexora((s) => s.updateDirection)

  const [title, setTitle] = useState("")
  const [dirTitle, setDirTitle] = useState("")
  const [dirColor, setDirColor] = useState<DirectionColor>("accent")
  const today = isoDate()

  const active = projects.filter((p) => !p.archived && p.status === "active")
  const attention = useMemo(
    () => listProjectsNeedingAttention(projects, tasks, today),
    [projects, tasks, today],
  )
  const directionStats = useMemo(
    () => buildDirectionActivity(directions, projects, tasks),
    [directions, projects, tasks],
  )

  const handleAdd = () => {
    if (!title.trim()) return
    addProject({ title: title.trim(), status: "active", priority: "medium" })
    setTitle("")
  }

  const handleAddDirection = () => {
    if (!dirTitle.trim()) return
    addDirection({ title: dirTitle.trim(), color: dirColor })
    setDirTitle("")
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Проекты и направления</h1>
          <p className="mt-1 text-sm text-muted">
            Направления → проекты → задачи. Неактивные проекты не архивируются сами.
          </p>
        </div>
        <div className="flex gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Новый проект..."
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Button onClick={handleAdd}>Добавить</Button>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[15px] font-medium tracking-tight">Направления</h2>
            <p className="text-xs text-muted">Крупные сферы деятельности и их активность</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={dirTitle}
              onChange={(e) => setDirTitle(e.target.value)}
              placeholder="Новое направление..."
              onKeyDown={(e) => e.key === "Enter" && handleAddDirection()}
            />
            <Select value={dirColor} onChange={(e) => setDirColor(e.target.value as DirectionColor)}>
              {DIRECTION_COLORS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={handleAddDirection}>
              Добавить
            </Button>
          </div>
        </div>

        {directionStats.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted">Пока нет направлений — создайте первое</Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {directionStats.map(({ direction, projectCount, openTaskCount, doneTaskCount, taskProgress, projectProgressAvg }) => (
              <Card key={direction.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Input
                    className="font-medium"
                    defaultValue={direction.title}
                    onBlur={(e) => {
                      const next = e.target.value.trim()
                      if (next && next !== direction.title) updateDirection(direction.id, { title: next })
                    }}
                  />
                  <Select
                    value={direction.color}
                    onChange={(e) => updateDirection(direction.id, { color: e.target.value as DirectionColor })}
                    className="w-28 shrink-0"
                  >
                    {DIRECTION_COLORS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>
                {direction.description != null && (
                  <p className="text-xs text-muted">{direction.description || "Без описания"}</p>
                )}
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-white/50">
                  <div>
                    <div className="text-sm font-medium tabular-nums text-white/80">{projectCount}</div>
                    <div>проекты</div>
                  </div>
                  <div>
                    <div className="text-sm font-medium tabular-nums text-white/80">{openTaskCount}</div>
                    <div>открыто</div>
                  </div>
                  <div>
                    <div className="text-sm font-medium tabular-nums text-white/80">{doneTaskCount}</div>
                    <div>готово</div>
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-white/40">
                    <span>Задачи</span>
                    <span>{taskProgress}%</span>
                  </div>
                  <Meter value={taskProgress} />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-white/40">
                    <span>Проекты</span>
                    <span>{projectProgressAvg}%</span>
                  </div>
                  <Meter value={projectProgressAvg} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {attention.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-medium tracking-tight">Требуют внимания</h2>
          <p className="text-xs text-muted">
            Давно без обновлений, на паузе или без открытых задач. Автоматически ничего не меняем.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attention.map(({ project, kind, reason }) => (
              <Card key={`attn-${project.id}`} className="space-y-3 border-amber-500/20 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{project.title}</div>
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-amber-200/90">
                    {KIND_BADGE[kind] ?? kind}
                  </span>
                </div>
                <p className="text-xs text-muted">{reason}</p>
                <div className="flex flex-wrap gap-2">
                  {project.status === "on_hold" ? (
                    <Button size="sm" onClick={() => updateProject(project.id, { status: "active" })}>
                      Возобновить
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => updateProject(project.id, { status: "on_hold" })}>
                      Пауза
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      updateProject(project.id, {
                        archived: true,
                        status: project.status === "active" ? "on_hold" : project.status,
                      })
                    }
                  >
                    Архивировать
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-[15px] font-medium tracking-tight">Активные проекты</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((project) => (
            <Card key={project.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{project.title}</div>
                <Badge priority={project.priority}>{project.priority}</Badge>
              </div>
              {project.description && <p className="text-sm text-muted">{project.description}</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{STATUS_LABEL[project.status]}</span>
                {project.progress != null && <span>• {project.progress}%</span>}
                {directions.find((d) => d.id === project.directionId) && (
                  <span>• {directions.find((d) => d.id === project.directionId)!.title}</span>
                )}
              </div>
              {directions.length > 0 && (
                <Select
                  value={project.directionId ?? ""}
                  onChange={(e) =>
                    updateProject(project.id, {
                      directionId: e.target.value || undefined,
                    })
                  }
                >
                  <option value="">Без направления</option>
                  {directions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => updateProject(project.id, { status: "completed" })}>
                  Завершить
                </Button>
                <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { status: "on_hold" })}>
                  Пауза
                </Button>
              </div>
            </Card>
          ))}
        </div>
        {active.length === 0 && <Card className="p-8 text-center text-muted">Нет активных проектов</Card>}
      </section>
    </div>
  )
}
