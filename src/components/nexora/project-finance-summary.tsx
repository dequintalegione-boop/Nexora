import { Link } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import type { FinanceCurrency } from "@/lib/nexora/types"

const formatMoney = (value: number, currency: FinanceCurrency) => new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 0 }).format(value)

export function ProjectFinanceSummary({ projectId, directionId }: { projectId?: string; directionId?: string }) {
  const transactions = useNexora((state) => state.transactions)
  const projects = useNexora((state) => state.projects)
  const directionProjectIds = new Set(projects.filter((project) => project.directionId === directionId).map((project) => project.id))
  const related = transactions.filter((item) => projectId
    ? item.projectId === projectId
    : directionId
      ? item.directionId === directionId || Boolean(item.projectId && directionProjectIds.has(item.projectId))
      : false)
  const currencies = [...new Set(related.map((item) => item.currency))]
  return <div className="mt-6 border-t border-white/10 pt-5">
    <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Финансы</h3><p className="mt-1 text-xs text-white/40">Операции, связанные с {projectId ? "проектом" : "направлением"}</p></div><Link to="/finance" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/[0.06]">Открыть финансы</Link></div>
    {!related.length ? <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-white/35">Пока нет связанных доходов или расходов. Добавь операцию в разделе «Финансы» и укажи эту связь.</p> : <div className="space-y-3">
      {currencies.map((currency) => {
        const income = related.filter((item) => item.currency === currency && item.kind === "income").reduce((sum,item) => sum + item.amount,0)
        const expense = related.filter((item) => item.currency === currency && item.kind === "expense").reduce((sum,item) => sum + item.amount,0)
        return <div key={currency} className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-[#1a2027] p-2"><p className="text-[10px] text-white/40">Доходы</p><p className="mt-1 text-sm font-semibold text-emerald-400">{formatMoney(income,currency)}</p></div>
          <div className="rounded-lg bg-[#1a2027] p-2"><p className="text-[10px] text-white/40">Расходы</p><p className="mt-1 text-sm font-semibold text-rose-400">{formatMoney(expense,currency)}</p></div>
          <div className="rounded-lg bg-[#1a2027] p-2"><p className="text-[10px] text-white/40">Итого · {currency}</p><p className="mt-1 text-sm font-semibold">{formatMoney(income-expense,currency)}</p></div>
        </div>
      })}
      <div className="space-y-1">{related.slice(0,4).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 text-xs"><span className="min-w-0 truncate text-white/65">{item.date} · {item.category}</span><span className={item.kind === "income" ? "shrink-0 text-emerald-400" : "shrink-0 text-rose-400"}>{item.kind === "income" ? "+" : "−"}{formatMoney(item.amount,item.currency)}</span></div>)}</div>
    </div>}
  </div>
}
