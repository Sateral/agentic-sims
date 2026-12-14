import { cookies } from "next/headers";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { sidebarData } from "@/lib/data";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [jar, data] = await Promise.all([cookies(), sidebarData()]);
  return (
    <SidebarProvider defaultOpen={jar.get("sidebar_state")?.value !== "false"}>
      <AppSidebar {...data} />
      <SidebarInset>
        <SiteHeader />
        <div className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 lg:px-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
