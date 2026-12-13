import { tr } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ProjectEditor } from "@/components/projects/ProjectEditor";
import { projectQuery } from "@/lib/projects";
import { pageMeta } from "@/lib/seo";
export const Route = createFileRoute("/_authenticated/projects/$projectId")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(projectQuery(params.projectId)),
  head: ({ loaderData }) => ({
    meta: pageMeta(
      loaderData?.name ?? tr("Project editor"),
      tr("Plan rooms, position cabinets and manage saved kitchen layouts in KitchenFlow."),
    ),
  }),
  component: ProjectPage,
});
function ProjectPage() {
  const { projectId } = Route.useParams();
  const { data } = useSuspenseQuery(projectQuery(projectId));
  return <ProjectEditor key={projectId} project={data} />;
}
