import { createFileRoute } from "@tanstack/react-router"
import { AnalyticsPage } from "@/components/nexora/analytics-page"
import { FinancialAnalyticsCard } from "@/components/nexora/financial-analytics-card"

function AnalyticsWithFinance() {
  return <div className="space-y-4"><AnalyticsPage /><div className="mx-auto w-full max-w-[1480px] px-4 pb-6 md:px-6"><FinancialAnalyticsCard /></div></div>
}

export const Route = createFileRoute("/analytics")({
  component: AnalyticsWithFinance,
})
