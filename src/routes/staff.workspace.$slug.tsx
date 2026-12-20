import { createFileRoute } from "@tanstack/react-router";
import { StaffPage } from "@/components/site/staff-page";
export const Route = createFileRoute("/staff/workspace/$slug")({
  head: () => ({
    meta: [{ name: "robots", content: "noindex,nofollow" }, { title: "Staff · Bago Market" }],
  }),
  component: Page,
});
function Page() {
  const { slug } = Route.useParams();
  return <StaffPage key={slug} slug={slug} />;
}
