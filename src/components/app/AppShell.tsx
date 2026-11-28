import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Library, Layers, Wrench, Hammer, Truck, Percent, LineChart, LayoutDashboard, Building2, Users, ShieldCheck, ScrollText, UserRound, LogOut, Moon, Sun, Check, ChevronsUpDown, Plus, FolderOpen } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "@/components/ui/sidebar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/site/Logo";
import { supabase } from "@/integrations/supabase/client";
import { setActiveOrgId, useActiveOrg } from "@/lib/org";
import type { Permission } from "@/lib/permissions";

type NavTo = "/projects" | "/dashboard" | "/settings" | "/team" | "/permissions" | "/audit" | "/library" | "/materials" | "/hardware" | "/labor" | "/suppliers" | "/margins" | "/simulator";
type NavItem = { to: NavTo; label: string; icon: typeof Users; perm?: Permission };
const LIB_NAV: NavItem[] = [
  { to: "/library", label: "Cabinets & accessories", icon: Library },
  { to: "/materials", label: "Materials", icon: Layers },
  { to: "/hardware", label: "Hardware", icon: Wrench, perm: "costs.view" },
  { to: "/labor", label: "Labour", icon: Hammer, perm: "costs.view" },
  { to: "/suppliers", label: "Suppliers", icon: Truck },
  { to: "/margins", label: "Margins", icon: Percent, perm: "costs.view" },
  { to: "/simulator", label: "Cost simulation", icon: LineChart, perm: "costs.view" },
];
const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderOpen },
  { to: "/settings", label: "Organization", icon: Building2 },
  { to: "/team", label: "Team", icon: Users },
  { to: "/permissions", label: "Permissions", icon: ShieldCheck },
  { to: "/audit", label: "Audit log", icon: ScrollText, perm: "audit.view" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { orgs, org, isLoading, can } = useActiveOrg();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);

  useEffect(() => {
    if (!isLoading && orgs.length === 0 && pathname !== "/onboarding" && pathname !== "/account") navigate({ to: "/onboarding", replace: true });
  }, [isLoading, orgs.length, pathname, navigate]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("kf.theme", next ? "dark" : "light");
  };

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    setActiveOrgId(null);
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="gap-3 p-3">
          <Link to="/dashboard" className="px-1"><Logo /></Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="w-full justify-between" aria-label="Switch organization">
                <span className="truncate">{org?.name ?? (isLoading ? "Loading…" : "No organization")}</span>
                <ChevronsUpDown className="opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuLabel>Organizations</DropdownMenuLabel>
              {orgs.map((o) => (
                <DropdownMenuItem key={o.id} onSelect={() => setActiveOrgId(o.id)}>
                  <span className="flex-1 truncate">{o.name}</span>
                  {o.id === org?.id && <Check />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate({ to: "/onboarding" })}><Plus /> New organization</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Library & pricing</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {LIB_NAV.filter((n) => !n.perm || can(n.perm)).map((n) => (
                  <SidebarMenuItem key={n.to}>
                    <SidebarMenuButton asChild isActive={pathname === n.to || pathname.startsWith(n.to + "/")}>
                      <Link to={n.to}><n.icon /> <span>{n.label}</span></Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV.filter((n) => !n.perm || can(n.perm)).map((n) => (
                  <SidebarMenuItem key={n.to}>
                    <SidebarMenuButton asChild isActive={pathname === n.to}>
                      <Link to={n.to}><n.icon /> <span>{n.label}</span></Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === "/account"}><Link to="/account"><UserRound /> <span>Account</span></Link></SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={toggleTheme}>{dark ? <Sun /> : <Moon />} <span>{dark ? "Light mode" : "Dark mode"}</span></SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={signOut}><LogOut /> <span>Log out</span></SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 items-center gap-3 border-b border-border px-4">
          <SidebarTrigger />
          {org && <span className="truncate text-sm text-muted-foreground">{org.name} · <span className="capitalize">{org.role}</span></span>}
        </header>
        <div className={pathname.startsWith("/projects/") ? "w-full min-w-0 p-3 sm:p-4" : "mx-auto w-full max-w-6xl p-4 sm:p-6"}>{isLoading ? <Skeleton className="h-40 w-full" /> : children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="break-words text-3xl font-medium">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}
