import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { simColor } from "@/lib/colors";
import { simulationList } from "@/lib/simulations";

export default function SimulationsPage() {
  return (
    <>
      <PageHeader
        title="Simulations"
        description={
          <>
            Every folder in <code className="text-foreground">simulations/</code> shows up here.
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {simulationList.map((s, i) => {
          const params = Object.keys(s.params.parse({}));
          return (
          <Card key={s.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ background: simColor(i) }} />
                {s.name}
              </CardTitle>
              <CardDescription>{s.description ?? "No description."}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {params.slice(0, 8).map((k) => (
                <Badge key={k} variant="secondary" className="font-mono text-[11px] font-normal">{k}</Badge>
              ))}
              {params.length > 8 && <Badge variant="outline">+{params.length - 8}</Badge>}
            </CardContent>
            <CardFooter className="justify-end text-xs text-muted-foreground">
              <Link href={`/analytics?sim=${s.id}`} className="flex items-center gap-1 hover:text-foreground">
                Analytics <ArrowUpRight className="size-3.5" />
              </Link>
            </CardFooter>
          </Card>
          );
        })}
      </div>
    </>
  );
}
