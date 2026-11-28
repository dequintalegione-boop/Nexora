import { useMemo } from "react"
import { useNexora } from "@/lib/nexora/store"
import {
  buildTimeDistribution,
  formatMinutes,
  summarizeByKind,
} from "@/lib/nexora/time-distribution"
import { Card, Meter } from "./ui"

type Props = {
  from: string
  to: string
  title?: string
}

export function TimeDistributionCard({ from, to, title = "Распределение времени" }: Props) {
  const sessions = useNexora((s) => s.sessions)
  const tasks = useNexora((s) => s.tasks)
  const projects = useNexora((s) => s.projects)

  const byKind = useMemo(() => summarizeByKind(sessions, from, to), [sessions, from, to])
  const buckets = useMemo(
    () =>
      buildTimeDistribution(sessions, {
        from,
        to,
        preferProject: true,
        tasks,
        projects,
      }).slice(0, 8),
    [sessions, from, to, tasks, projects],
  )

  return (
    <Card className="space-y-4 p-5 md:p-6">
      <div>
        <h2 className="text-[15px] font-medium tracking-tight">{title}</h2>
        <p className="mt-0.5 text-xs text-white/40">
          Куда ушло время по факту · {formatMinutes(byKind.total)} за период
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 text-center text-[11px] text-white/50">
        <div>
          <div className="text-sm font-medium tabular-nums text-white/85">{formatMinutes(byKind.focus)}</div>
          <div>фокус</div>
        </div>
        <div>
          <div className="text-sm font-medium tabular-nums text-white/85">{formatMinutes(byKind.break)}</div>
          <div>перерыв</div>
        </div>
        <div>
          <div className="text-sm font-medium tabular-nums text-white/85">{formatMinutes(byKind.free)}</div>
          <div>свободное</div>
        </div>
      </div>

      {buckets.length === 0 ? (
        <p className="text-sm text-muted">Нет сессий за выбранный период</p>
      ) : (
        <ul className="space-y-3">
          {buckets.map((b) => (
            <li key={b.key}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{b.label}</span>
                <span className="shrink-0 text-xs tabular-nums text-white/40">
                  {formatMinutes(b.minutes)} · {b.percent}%
                </span>
              </div>
              <Meter value={b.percent} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
