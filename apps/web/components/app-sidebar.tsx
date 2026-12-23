"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartLine, Clapperboard, Cpu, LayoutGrid, Plus, Settings, Shapes } from "lucide-react";
import { YouTubeIcon } from "./youtube-icon";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { simColor } from "@/lib/colors";

export interface SidebarData {
  sims: { id: string; name: string }[];
  activeRenders: number;
  youtube: { name: string } | null;
  workerOnline: boolean;
}

const nav = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/renders", label: "Renders", icon: Clapperboard },
  { href: "/analytics", label: "Analytics", icon: ChartLine },
  { href: "/simulations", label: "Simulations", icon: Shapes },
];

export function AppSidebar({ sims, activeRenders, youtube, workerOnline }: SidebarData) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2}>
                    <circle cx="12" cy="12" r="8.5" strokeDasharray="44 10" />
                    <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
                  </svg>
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="font-semibold text-sidebar-accent-foreground">Simulation Reels</span>
                  <span className="text-xs text-muted-foreground">Studio</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {nav.map(({ href, label, icon: Icon }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild isActive={isActive(href)} tooltip={label}>
                  <Link href={href}>
                    <Icon />
                    <span>{label}</span>
                  </Link>
                </SidebarMenuButton>
                {href === "/renders" && activeRenders > 0 && <SidebarMenuBadge>{activeRenders}</SidebarMenuBadge>}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Simulations</SidebarGroupLabel>
          <SidebarGroupAction asChild title="New render">
            <Link href="/renders#new">
              <Plus />
            </Link>
          </SidebarGroupAction>
          <SidebarMenu>
            {sims.map((s, i) => (
              <SidebarMenuItem key={s.id}>
                <SidebarMenuButton asChild tooltip={s.name}>
                  <Link href={`/analytics?sim=${s.id}`}>
                    <span className="flex size-4 items-center justify-center">
                      <span className="size-2 rounded-full" style={{ background: simColor(i) }} />
                    </span>
                    <span>{s.name}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={isActive("/settings")} tooltip="Settings">
              <Link href="/settings">
                <Settings />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={workerOnline ? "Worker is on" : "Worker is off"}>
              <Link href="/settings">
                <Cpu />
                <span>{workerOnline ? "Worker is on" : "Worker is off"}</span>
                <span className={`ml-auto size-2 shrink-0 rounded-full ${workerOnline ? "bg-success" : "bg-muted-foreground/40"}`} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={youtube ? youtube.name : "Connect YouTube"}>
              <Link href="/settings">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent">
                  <YouTubeIcon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate font-medium text-sidebar-accent-foreground">{youtube?.name ?? "YouTube"}</span>
                  <span className="truncate text-xs text-muted-foreground">{youtube ? "Connected" : "Not connected"}</span>
                </span>
                <span className={`ml-auto size-2 shrink-0 rounded-full ${youtube ? "bg-success" : "bg-muted-foreground/40"}`} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
