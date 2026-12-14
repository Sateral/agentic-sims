import Link from "next/link";
import { connection } from "next/server";
import { ArrowUpRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { simColor } from "@/lib/colors";
import { listSimulations } from "@/lib/data";
import { ago } from "@/lib/format";

export default async function SimulationsPage() {
  await connection();
  const sims = await listSimulations();
  return (
    <>
      <PageHeader
        title="Simulations"
        description={
          <>
            Every folder in <code className="text-foreground">simulations/</code> shows up here once the worker starts.
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sims.map((s, i) => (
          <Card key={s.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ background: simColor(i) }} />
                {s.name}
              </CardTitle>
              <CardDescription>{s.description ?? "No description."}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {Object.keys(s.defaults).slice(0, 8).map((k) => (
                <Badge key={k} variant="secondary" className="font-mono text-[11px] font-normal">{k}</Badge>
              ))}
              {Object.keys(s.defaults).length > 8 && <Badge variant="outline">+{Object.keys(s.defaults).length - 8}</Badge>}
            </CardContent>
            <CardFooter className="justify-between text-xs text-muted-foreground">
              <span>Synced {ago(s.updatedAt)}</span>
              <Link href={`/analytics?sim=${s.id}`} className="flex items-center gap-1 hover:text-foreground">
                Analytics <ArrowUpRight className="size-3.5" />
              </Link>
            </CardFooter>
          </Card>
        ))}
      </div>
    </>
  );
}
