"use client";

import { useActionState, useState } from "react";
import { ChevronDown, Loader2, Play } from "lucide-react";
import type { Simulation } from "@reels/db";
import { createRender, type FormState } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Sim = Pick<Simulation, "id" | "name" | "paramsSchema" | "defaults">;

export function NewRenderForm({ sims }: { sims: Sim[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createRender, {});
  const [simId, setSimId] = useState(sims[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const sim = sims.find((s) => s.id === simId);
  const properties = Object.entries((sim?.paramsSchema.properties ?? {}) as Record<string, { type?: string; description?: string }>);

  if (sims.length === 0) {
    return (
      <Card className="border-dashed py-8 text-center text-sm text-muted-foreground">
        No simulations yet. Start the worker once (npm run worker) to publish them.
      </Card>
    );
  }

  return (
    <Card id="new" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>New render</CardTitle>
        <CardDescription>Leave the seed empty to let the worker pick one that ends between 25 and 55 seconds.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="sim">Simulation</Label>
              <Select name="sim" value={simId} onValueChange={setSimId}>
                <SelectTrigger id="sim" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sims.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="seed">Seed</Label>
              <Input id="seed" name="seed" inputMode="numeric" placeholder="Auto" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clip">Clip on top</Label>
              <Input id="clip" name="clip" placeholder="Optional path to a video file" />
            </div>
          </div>

          {properties.length > 0 && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setOpen(!open)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
              >
                <ChevronDown className={`size-4 transition-transform ${open ? "" : "-rotate-90"}`} />
                Parameters
                <span className="text-xs">({properties.length}, blank uses the default or per-seed variation)</span>
              </button>
              <div hidden={!open} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {properties.map(([key, prop]) => (
                  <div key={`${simId}.${key}`} className="space-y-1.5" title={prop.description}>
                    <Label htmlFor={`param.${key}`} className="text-xs font-normal text-muted-foreground">{key}</Label>
                    {prop.type === "boolean" ? (
                      <Select name={`param.${key}`}>
                        <SelectTrigger id={`param.${key}`} size="sm" className="w-full">
                          <SelectValue placeholder="Default" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="true">true</SelectItem>
                          <SelectItem value="false">false</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input id={`param.${key}`} name={`param.${key}`} placeholder={String(sim?.defaults[key] ?? "")} className="h-8" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-4">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Play />}
              {pending ? "Queueing..." : "Render video"}
            </Button>
            {state.error && <span className="text-sm text-destructive">{state.error}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
