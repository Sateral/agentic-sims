import type { Metadata } from "next";
import Link from "next/link";
import { ChartLine, Clapperboard, LayoutDashboard, Settings, Shapes } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = { title: "Simulation Reels" };

const nav = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/renders", label: "Renders", icon: Clapperboard },
  { href: "/analytics", label: "Analytics", icon: ChartLine },
  { href: "/simulations", label: "Simulations", icon: Shapes },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen">
        <aside className="w-56 shrink-0 border-r border-line bg-panel px-3 py-5">
          <div className="mb-6 px-3 text-sm font-semibold tracking-wide">Simulation Reels</div>
          <nav className="flex flex-col gap-1">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-line/60 hover:text-zinc-100">
                <Icon size={16} /> {label}
              </Link>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 px-8 py-7">{children}</main>
      </body>
    </html>
  );
}
