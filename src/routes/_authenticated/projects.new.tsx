import { tr } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { ProjectWizard } from "@/components/projects/ProjectWizard";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/projects/new")({
  head: () => ({ meta: pageMeta(tr("New project"), tr("Create a new project step by step.")) }),
  component: NewProjectPage,
});

function NewProjectPage() {
  return <ProjectWizard />;
}
