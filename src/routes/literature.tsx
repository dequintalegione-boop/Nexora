import { createFileRoute } from "@tanstack/react-router"
import { LiteraturePage } from "@/components/nexora/literature-page"

export const Route = createFileRoute("/literature")({
  component: LiteraturePage,
})
