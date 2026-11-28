import { useMemo, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { isoDate } from "@/lib/nexora/dates"
import { listProjectsNeedingAttention } from "@/lib/nexora/projects-logic"
import type { ProjectStatus } from "@/lib/nexora/types"
import { Button, Card, Input, Badge } from "./ui"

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
  const addProject = useNexora((s) => s.addProject)
  const updateProject = useNexora((s) => s.updateProject)

  const [title, setTitle] = useState("")
  const today = isoDate()

  const active = projects.filter((p) => !p.archived && p.status === "active")
  const attention = useMemo(
    () => listProjectsNeedingAttention(projects, tasks, today),
    [projects, tasks, today],
  )

  const handleAdd = () => {
    if (!title.trim()) return
    addProject({ title: title.trim(), status: "active", priority: "medium" })
    setTitle("")
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Проекты</h1>
          <p className="mt-1 text-sm text-muted">
            Неактивные проекты не архивируются сами — только вы решаете, что с ними сделать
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
                    onClick={() => updateProject(project.id, { archived: true, status: project.status === "active" ? "on_hold" : project.status })}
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
        <h2 className="text-[15px] font-medium tracking-tight">Активные</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((project) => (
            <Card key={project.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{project.title}</div>
                <Badge priority={project.priority}>{project.priority}</Badge>
              </div>
              {project.description && <p className="text-sm text-muted">{project.description}</p>}
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>{STATUS_LABEL[project.status]}</span>
                {project.progress != null && <span>• {project.progress}%</span>}
              </div>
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
