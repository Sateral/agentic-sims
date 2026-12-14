import type { Metadata } from "next";
import { cookies } from "next/headers";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { sidebarData } from "@/lib/data";
import "./globals.css";

export const metadata: Metadata = { title: "Simulation Reels" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [jar, data] = await Promise.all([cookies(), sidebarData()]);
  return (
    <html lang="en" className={`dark ${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans">
        <TooltipProvider delayDuration={200}>
          <SidebarProvider defaultOpen={jar.get("sidebar_state")?.value !== "false"}>
            <AppSidebar {...data} />
            <SidebarInset>
              <SiteHeader />
              <div className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 lg:px-10">{children}</div>
            </SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
