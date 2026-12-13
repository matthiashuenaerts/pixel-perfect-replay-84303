import { tr, tx } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Archive, ArrowUpRight, Download, FolderOpen, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { ProjectWizard } from "@/components/projects/ProjectWizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { projectsQuery } from "@/lib/projects";
import { download, toCsv } from "@/lib/library";
import { STATUSES, sceneSchema } from "@/lib/planner/model";
import { bounds } from "@/lib/planner/geometry";
import { pageMeta } from "@/lib/seo";
import { useActiveOrg } from "@/lib/org";
export const Route = createFileRoute("/_authenticated/projects/")({
  head: () => ({
    meta: pageMeta(
      tr("Projects"),
      tr("Client projects, room measurements and kitchen layouts in your KitchenFlow workspace."),
    ),
  }),
  component: Projects,
});
function Projects() {
  const { org, can } = useActiveOrg();
  const query = useQuery({ ...projectsQuery(org?.id ?? ""), enabled: !!org });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [q, setQ] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("recent"),
    [page, setPage] = useState(0);
  if (!org) return null;
  const manage = can("projects.manage");
  const all = query.data ?? [];
  const filtered = all
    .filter(
      (p) =>
        (status === "all" || p.status === status) &&
        `${p.name} ${p.address} ${p.clients?.name ?? ""}`.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : b.updated_at.localeCompare(a.updated_at),
    );
  const visible = filtered.slice(page * 12, page * 12 + 12);
  async function archive(id: string) {
    if (!window.confirm(tr("Archive this project?"))) return;
    const { error } = await supabase
      .from("projects")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) toast.error(error.message);
    else await qc.invalidateQueries({ queryKey: ["projects"] });
  }
  return (
    <>
      <PageHeader
        title={tr("Projects")}
        description={tr`${all.length} projects · ${all.filter((p) => !["completed", "installed"].includes(p.status)).length} active`}
      >
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              download(
                "kitchenflow-projects.csv",
                toCsv(
                  filtered.map((p) => ({
                    name: p.name,
                    client: p.clients?.name,
                    address: p.address,
                    status: p.status,
                    vat_rate: p.vat_rate,
                    updated: p.updated_at,
                  })),
                ),
              )
            }
          >
            <Download />{tr("Export")}</Button>
          {manage && (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus />{tr("New project")}</Button>
          )}
        </div>
      </PageHeader>
      <div className="mb-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_180px]">
        <div className="relative">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label={tr("Search projects")}
            placeholder={tr("Search projects, clients or address")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(0);
          }}
        >
          <SelectTrigger aria-label={tr("Project status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("All statuses")}</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s} className="capitalize">
                {tx(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger aria-label={tr("Sort projects")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">{tr("Recently updated")}</SelectItem>
            <SelectItem value="name">{tr("Name A–Z")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {query.error ? (
        <p className="text-destructive">{tx(query.error.message)}</p>
      ) : query.isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : !visible.length ? (
        <div className="py-20 text-center">
          <FolderOpen className="mx-auto mb-4 size-10 text-muted-foreground" />
          <h2 className="text-xl">
            {all.length ? tr("No matching projects") : tr("Your first project starts here")}
          </h2>
          {manage && !all.length && (
            <Button className="mt-5" onClick={() => setOpen(true)}>
              <Plus />{tr("New project")}</Button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => {
            const parsed = sceneSchema.safeParse(p.scene),
              room = parsed.success ? parsed.data.rooms[0] : null,
              b = room ? bounds(room) : null;
            return (
              <article
                key={p.id}
                className="overflow-hidden rounded-md border border-border bg-card"
              >
                <Link
                  to="/projects/$projectId"
                  params={{ projectId: p.id }}
                  className="block bg-secondary/40 p-5"
                >
                  <svg
                    viewBox={
                      b
                        ? `${b.x - 350} ${b.y - 350} ${b.width + 700} ${b.height + 700}`
                        : "0 0 500 350"
                    }
                    className="h-40 w-full"
                    role="img"
                    aria-label={tr`${p.name} room plan`}
                  >
                    {room?.walls.map((w) => (
                      <line
                        key={w.id}
                        x1={w.a.x}
                        y1={w.a.y}
                        x2={w.b.x}
                        y2={w.b.y}
                        className="stroke-foreground"
                        strokeWidth={w.thickness}
                      />
                    ))}
                    {parsed.success &&
                      parsed.data.items
                        .filter((i) => i.roomId === room?.id)
                        .map((i) => (
                          <rect
                            key={i.id}
                            x={i.x}
                            y={i.y}
                            width={i.w}
                            height={i.d}
                            transform={`rotate(${i.rotation} ${i.x} ${i.y})`}
                            className="fill-accent/50 stroke-primary"
                            strokeWidth="15"
                          />
                        ))}
                  </svg>
                </Link>
                <div className="p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: p.id }}
                      className="break-words font-medium hover:underline"
                    >
                      {tx(p.name)}
                    </Link>
                    <Badge variant="secondary" className="capitalize">
                      {tx(p.status)}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {tx(p.clients?.name) ?? tr("No client assigned")}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {tx(p.address) || tr("No site address")}
                  </p>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {new Date(p.updated_at).toLocaleDateString()}
                    </span>
                    <div className="flex gap-1">
                      {manage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={tr`Archive ${p.name}`}
                          title={tr("Archive project")}
                          onClick={() => void archive(p.id)}
                        >
                          <Archive />
                        </Button>
                      )}
                      <Button asChild variant="ghost" size="icon" title={tr("Open project")}>
                        <Link
                          to="/projects/$projectId"
                          params={{ projectId: p.id }}
                          aria-label={tr`Open ${p.name}`}
                        >
                          <ArrowUpRight />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {filtered.length > 12 && (
        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{tr("Previous")}</Button>
          <span className="text-sm">
            {page + 1} / {Math.ceil(filtered.length / 12)}
          </span>
          <Button
            variant="outline"
            disabled={(page + 1) * 12 >= filtered.length}
            onClick={() => setPage((p) => p + 1)}
          >{tr("Next")}</Button>
        </div>
      )}
      {open && <ProjectWizard open={open} onOpenChange={setOpen} />}
    </>
  );
}
