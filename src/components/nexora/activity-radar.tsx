import { activityPeriods, type radarRows, type RadarOptions } from "@/lib/nexora/development"
import type { DirectionColor } from "@/lib/nexora/types"
import { parseISODate } from "@/lib/nexora/dates"

type Rows = ReturnType<typeof radarRows>

export function directionTint(color: DirectionColor) {
  return color === "warn" ? "#fbbf24" : color === "ok" ? "#4ade80" : "var(--color-accent)"
}

function point(angle: number, radius: number) {
  return { x: 200 + Math.sin(angle) * radius, y: 160 - Math.cos(angle) * radius }
}

const date = (day: string) =>
  parseISODate(day).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
const plural = new Intl.PluralRules("ru-RU")
export function taskCount(n: number) {
  const form = plural.select(n)
  return n.toLocaleString("ru-RU") + (form === "one" ? " задача" : form === "few" ? " задачи" : " задач")
}

export function ActivityRadar({
  rows,
  max,
  today,
  period,
  mode,
}: {
  rows: Rows
  max: number
  today: string
  period: RadarOptions["period"]
  mode: RadarOptions["mode"]
}) {
  const format = mode === "tasks" ? taskCount : (n: number) => Math.round(n).toLocaleString("ru-RU") + " мин"
  const title =
    mode === "tasks" ? "Выполненные задачи по направлениям" : "Баланс времени по направлениям в минутах"
  const count = rows.length
  const { first, last, previousFirst, previousLast } = activityPeriods(today, period)
  const current = rows.reduce((sum, r) => sum + r.value, 0)
  const previous = rows.reduce((sum, r) => sum + r.previous, 0)
  const axes = rows.map((row, i) => {
    const angle = (2 * Math.PI * i) / count
    return {
      row,
      end: point(angle, 100),
      label: { x: point(angle, 157).x, y: point(angle, 132).y },
      current: point(angle, (100 * row.value) / max),
      previous: point(angle, (100 * row.previous) / max),
    }
  })
  // A single direction or opposing pair can only span a line. Keep the grid
  // as a distance guide, with rays only for actual directions.
  const sides = count < 3 ? 4 : count
  function grid(radius: number) {
    return Array.from({ length: sides }, (_, i) => {
      const p = point((2 * Math.PI * i) / sides, radius)
      return p.x + "," + p.y
    }).join(" ")
  }
  function shape(key: "current" | "previous") {
    const points = axes.map((axis) => axis[key].x + "," + axis[key].y)
    if (count < 3) points.unshift("200,160")
    return points.join(" ")
  }
  const compact = count > 8
  return (
    <div className="grid grid-cols-1 items-center justify-center gap-3 rounded-2xl bg-[var(--color-accent-soft)] p-2 md:grid-cols-[minmax(0,440px)_auto] md:gap-8 md:px-6">
      <div className="relative mx-auto aspect-[5/4] w-full max-w-[440px] min-w-0">
        <svg
          role="img"
          aria-label={`${title}. За ${period} дней — ${format(current)}, за предыдущие — ${format(previous)}. Подробности ниже.`}
          viewBox="0 0 400 320"
          className="block h-full w-full"
        >
          <g fill="none" stroke="currentColor" strokeOpacity=".16">
            {[25, 50, 75, 100].map((level) => (
              <polygon key={level} points={grid(level)} />
            ))}
            {axes.map(({ row, end }) => (
              <line key={row.direction.id} x1={200} y1={160} x2={end.x} y2={end.y} />
            ))}
          </g>
          <polygon
            points={shape("current")}
            fill="var(--color-accent)"
            fillOpacity=".22"
            stroke="var(--color-accent)"
            strokeWidth={count < 3 ? 6 : 2.5}
            strokeLinejoin="round"
          />
          <polygon
            points={shape("previous")}
            stroke="currentColor"
            strokeOpacity=".8"
            fill="none"
            strokeDasharray="5 5"
            strokeWidth="2"
          />
          {axes.map(({ row, current, previous, end }) => (
            <g key={row.direction.id}>
              <title>
                {row.direction.title} · {format(row.value)} · ранее {format(row.previous)}
              </title>
              <circle cx={end.x} cy={end.y} r="3" fill={directionTint(row.direction.color)} />
              {row.previous > 0 && (
                <circle
                  cx={previous.x}
                  cy={previous.y}
                  r="6"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity=".75"
                />
              )}
              {row.value > 0 && (
                <circle
                  cx={current.x}
                  cy={current.y}
                  r="4.5"
                  fill={directionTint(row.direction.color)}
                  stroke="var(--color-border)"
                  strokeWidth="1.5"
                />
              )}
            </g>
          ))}
        </svg>
        <div aria-hidden="true">
          {axes.map(({ row, label }, i) => {
            // On dense charts use keys into the full text list instead of overlapping names.
            if (compact && i % Math.ceil(count / 16)) return null
            return (
              <div
                key={row.direction.id}
                className="absolute w-[21%] -translate-x-1/2 -translate-y-1/2 text-center text-xs leading-tight sm:text-sm"
                style={{ left: label.x / 4 + "%", top: label.y / 3.2 + "%" }}
              >
                {compact ? (
                  i + 1
                ) : (
                  <>
                    <div className="truncate" title={row.direction.title}>
                      {row.direction.title}
                    </div>
                    <strong className="block truncate tabular-nums">
                      {Math.round(row.value).toLocaleString("ru-RU")}
                    </strong>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 px-1 pb-2 text-xs md:grid-cols-1 md:gap-5 md:pb-0">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-5 border-t-2 border-accent" />
            Сейчас
          </div>
          <strong className="my-1 block text-base text-accent tabular-nums md:text-xl">
            {format(current)}
          </strong>
          <span className="text-muted">
            {date(first)} – {date(last)}
          </span>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="w-5 border-t-2 border-dashed" />
            Ранее
          </div>
          <strong className="my-1 block text-base tabular-nums md:text-xl">{format(previous)}</strong>
          <span className="text-muted">
            {date(previousFirst)} – {date(previousLast)}
          </span>
        </div>
        <div className="col-span-full text-muted">
          {current || previous
            ? "Шкала · 0–" + format(max)
            : mode === "tasks"
              ? "Нет выполненных задач"
              : "Нет записей времени"}
        </div>
      </div>
    </div>
  )
}
