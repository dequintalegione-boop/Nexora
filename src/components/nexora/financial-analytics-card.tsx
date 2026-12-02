import { useMemo } from "react"
import { useNexora } from "@/lib/nexora/store"
import type { FinanceCurrency } from "@/lib/nexora/types"
import { Card } from "./ui"

const formatMoney = (value: number, currency: FinanceCurrency) => new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 0 }).format(value)

export function FinancialAnalyticsCard() {
  const transactions = useNexora((state) => state.transactions)
  const projects = useNexora((state) => state.projects)
  const directions = useNexora((state) => state.directions)
  const summaries = useMemo(() => {
    const currencies = [...new Set(transactions.map((item) => item.currency))]
    return currencies.map((currency) => {
      const rows = transactions.filter((item) => item.currency === currency)
      const income = rows.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amount, 0)
      const expense = rows.filter((item) => item.kind === "expense").reduce((sum, item) => sum + item.amount, 0)
      const group = (key: "projectId" | "directionId", source: Array<{ id: string; title: string }>) => source.map((entity) => {
        const related = rows.filter((item) => key === "directionId"
          ? item.directionId === entity.id || Boolean(item.projectId && projects.some((project) => project.id === item.projectId && project.directionId === entity.id))
          : item[key] === entity.id)
        return { title: entity.title, income: related.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amount, 0), expense: related.filter((item) => item.kind === "expense").reduce((sum, item) => sum + item.amount, 0) }
      }).filter((item) => item.income > 0 || item.expense > 0).sort((a,b) => b.income - a.income)
      const categories = [...new Set(rows.map((item) => item.category))].map((title) => {
        const related = rows.filter((item) => item.category === title)
        return { title, income: related.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amount, 0), expense: related.filter((item) => item.kind === "expense").reduce((sum, item) => sum + item.amount, 0) }
      }).sort((a, b) => (b.income + b.expense) - (a.income + a.expense))
      return { currency, income, expense, projects: group("projectId", projects), directions: group("directionId", directions), categories }
    })
  }, [transactions, projects, directions])

  return <Card className="space-y-4 p-4">
    <div><h2 className="font-semibold">Финансовый результат</h2><p className="mt-1 text-xs text-muted">Доходы и расходы по проектам и направлениям за всё время</p></div>
    {!summaries.length ? <p className="text-sm text-muted">Добавь операции в разделе «Финансы», чтобы увидеть вклад проектов и направлений.</p> : summaries.map((summary) => <div key={summary.currency} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3"><div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-muted">Доходы</p><p className="mt-1 font-semibold text-emerald-400">{formatMoney(summary.income, summary.currency)}</p></div><div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-muted">Расходы</p><p className="mt-1 font-semibold text-rose-400">{formatMoney(summary.expense, summary.currency)}</p></div><div className="rounded-xl bg-white/[0.03] p-3"><p className="text-xs text-muted">Результат</p><p className="mt-1 font-semibold">{formatMoney(summary.income-summary.expense, summary.currency)}</p></div></div>
      {[{label:"Проекты",items:summary.projects},{label:"Направления",items:summary.directions},{label:"Категории",items:summary.categories}].map((group) => <div key={group.label}><h3 className="mb-2 text-sm font-medium">{group.label}</h3>{group.items.length ? <div className="space-y-2">{group.items.slice(0,5).map((item) => <div key={item.title} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate">{item.title}</span><span className="shrink-0 tabular-nums text-xs text-muted">+{formatMoney(item.income,summary.currency)} / −{formatMoney(item.expense,summary.currency)}</span></div>)}</div> : <p className="text-xs text-muted">Нет связанных операций</p>}</div>)}
    </div>)}
  </Card>
}
