"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown, Dices, Loader2, Play, RotateCcw, TriangleAlert } from "lucide-react";
import { z } from "zod";
import {
  chooseParam,
  DEFAULT_FINISH_WINDOW,
  resolveParams,
  type Overrides,
  type SimulationDefinition,
} from "@reels/core";
import { endingOf, searchSeed, type SearchResult } from "@reels/casting";
import { createRender } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { SimulationPlayer } from "@/components/simulation-player";
import { simulationDefs, simulationList } from "@/lib/simulations";

/** What a simulation's schema says about one parameter. */
interface Field {
  type?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  title?: string;
  description?: string;
  unit?: string;
  step?: number;
  /** Names for the options of an enum. */
  labels?: Record<string, string>;
  /** Too technical for the form. */
  hidden?: boolean;
}

const randomSeed = () => Math.floor(Math.random() * 1e6);
const seconds = (n: number) => `${Math.round(n)} s`;

export function NewRenderForm() {
  const [simId, setSimId] = useState(simulationList[0]?.id ?? "");
  const def = simulationDefs.get(simId);

  if (!def) {
    return (
      <Card className="border-dashed py-8 text-center text-sm text-muted-foreground">
        No simulations yet. Add a folder to simulations/ to see it here.
      </Card>
    );
  }
  return (
    <Card id="new" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>New render</CardTitle>
        <CardDescription>Change anything you like. Settings that depend on each other adjust on their own.</CardDescription>
      </CardHeader>
      <CardContent>
        <RenderSettings key={def.id} def={def}>
          <div className="space-y-2">
            <Label htmlFor="sim">Simulation</Label>
            <Select value={simId} onValueChange={setSimId}>
              <SelectTrigger id="sim" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {simulationList.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </RenderSettings>
      </CardContent>
    </Card>
  );
}

/**
 * Plays seeds in short slices, so the page stays responsive, until one gives a good video. `result` is null
 * while it looks; `last` is what it found before that.
 */
function useSearch(def: SimulationDefinition, start: number | null, fixedSeed: number | null, overrides: Overrides) {
  const [found, setFound] = useState<{ for: { start: number | null }; result: SearchResult } | null>(null);
  const latest = useRef(found);
  // Identifies the settings a result belongs to, so an outdated one is never shown or rendered.
  const request = useMemo(() => ({ def, start, fixedSeed, overrides }), [def, start, fixedSeed, overrides]);

  useEffect(() => {
    const { def, start, fixedSeed, overrides } = request;
    if (start === null) return;
    const finish = (result: SearchResult) => setFound((latest.current = { for: request, result }));
    // "Try another seed" changes the start, and then the previous one is not wanted.
    const previous = latest.current?.for.start === start ? latest.current.result : undefined;
    const search = searchSeed(def, start, overrides, previous);
    let timer = setTimeout(function slice() {
      if (fixedSeed !== null) return finish({ ending: endingOf(def, fixedSeed, overrides), tuned: {} });
      const until = performance.now() + 20;
      while (performance.now() < until) {
        const next = search.next();
        if (next.done) return finish(next.value);
      }
      timer = setTimeout(slice);
    }, 120); // wait for the slider to settle
    return () => clearTimeout(timer);
  }, [request]);

  return { result: found?.for === request ? found.result : null, last: found?.for.start === start ? found.result : null };
}

function RenderSettings({ def, children }: { def: SimulationDefinition; children: React.ReactNode }) {
  const [overrides, setOverrides] = useState<Overrides>({});
  const [released, setReleased] = useState<string[]>([]);
  const [start, setStart] = useState<number | null>(null);
  const [seedText, setSeedText] = useState("");
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, submit] = useTransition();
  // Random only in the browser, so the server-rendered page matches.
  useEffect(() => setStart(randomSeed()), []);

  const fields = useMemo(() => Object.entries((z.toJSONSchema(def.params, { io: "input" }).properties ?? {}) as Record<string, Field>).filter(([, f]) => !f.hidden), [def]);
  const title = (key: string) => fields.find(([k]) => k === key)?.[1].title ?? key;

  const seedValid = /^\d{1,9}$/.test(seedText);
  const fixedSeed = seedValid ? Number(seedText) : null;
  const { result, last } = useSearch(def, start, fixedSeed, overrides);
  const ending = result?.ending ?? null;
  // While looking, settings on auto stay as they were rather than jump around.
  const shown = result ?? last;
  const seed = fixedSeed ?? shown?.ending?.seed ?? start ?? 0;
  const values = valuesFor(def, seed, overrides, shown?.tuned);
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;

  const change = (key: string, value: unknown) => {
    const next = chooseParam(def, seed, overrides, key, value);
    setOverrides(next.overrides);
    setReleased(next.released);
  };
  const reset = (key: string) => {
    const { [key]: _, ...rest } = overrides;
    setOverrides(rest);
    setReleased([]);
  };
  const render = () =>
    submit(async () => {
      if (!ending) return;
      const failed = await createRender({ sim: def.id, seed: ending.seed, params: { ...overrides, ...result?.tuned } });
      setError(failed?.error);
    });

  return (
    <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_280px] xl:grid-rows-[1fr_auto]">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          {children}
          <div className="space-y-2">
            <Label htmlFor="seed">Seed</Label>
            <div className="flex gap-2">
              <Input
                id="seed"
                inputMode="numeric"
                placeholder={ending && fixedSeed === null ? `Auto (${ending.seed})` : "Auto"}
                value={seedText}
                onChange={(e) => setSeedText(e.target.value.trim())}
                aria-invalid={seedText !== "" && !seedValid}
              />
              <Button variant="outline" size="icon" aria-label="Try another seed" title="Try another seed" onClick={() => { setSeedText(""); setStart(randomSeed()); }}>
                <Dices />
              </Button>
            </div>
          </div>
        </div>

        {fields.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-sm font-medium">
                <ChevronDown className={`size-4 transition-transform ${open ? "" : "-rotate-90"}`} /> Settings
                <span className="font-normal text-muted-foreground">Anything you leave on auto varies per video.</span>
              </button>
              {Object.keys(overrides).length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => { setOverrides({}); setReleased([]); }}>
                  <RotateCcw /> Reset all
                </Button>
              )}
            </div>
            {open && (
              <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 2xl:grid-cols-3">
                {fields.map(([key, field]) => (
                  <ParamField
                    key={key}
                    id={key}
                    field={field}
                    value={values[key]}
                    chosen={key in overrides}
                    onChange={(v) => change(key, v)}
                    onReset={() => reset(key)}
                  />
                ))}
              </div>
            )}
            {released.length > 0 && (
              <p className="text-sm text-warning">{released.map(title).join(" and ")} went back to auto to make your last change possible.</p>
            )}
          </div>
        )}
      </div>

      <SimulationPlayer
        sim={def.id}
        video={ending && { seed: ending.seed, params: { ...overrides, ...result?.tuned } }}
        className="mx-auto w-full max-w-[280px] xl:row-span-2"
      />

      <div className="flex flex-wrap items-center gap-4 border-t pt-5">
        <Button onClick={render} disabled={pending || !ending || (seedText !== "" && !seedValid)}>
          {pending ? <Loader2 className="animate-spin" /> : <Play />}
          {pending ? "Queueing..." : "Render video"}
        </Button>
        <p className="text-sm text-muted-foreground" role="status">
          {seedText !== "" && !seedValid ? (
            <span className="text-destructive">A seed is a whole number. Leave it empty for auto.</span>
          ) : !result ? (
            fixedSeed === null && def.casting ? "Comparing runs to find an exciting one..." : "Playing it through..."
          ) : !ending ? (
            <Warning>{fixedSeed !== null ? "This seed never finishes in time." : "This never finishes in time."} Make it easier, for example with {def.pace ? `a different ${title(def.pace.param).toLowerCase()}` : "other settings"}.</Warning>
          ) : !ending.fits ? (
            <Warning>Ends after {seconds(ending.finishTime)}, outside the usual {min} to {seconds(max)}. You can still render it.</Warning>
          ) : (
            <>
              Ends after {seconds(ending.finishTime)}.
              {fixedSeed === null && def.casting && " The most dramatic of the runs compared."}
              {Object.keys(result.tuned).map((key) => ` ${title(key)} was adjusted to get a good length.`)}
            </>
          )}
        </p>
        {error && <span className="text-sm text-destructive">{error}</span>}
      </div>
    </div>
  );
}

/** The tuned value of an earlier search may not go together with a setting changed since. */
function valuesFor(def: SimulationDefinition, seed: number, overrides: Overrides, tuned: Overrides = {}): Overrides {
  try {
    return resolveParams(def, seed, { ...tuned, ...overrides });
  } catch {
    return resolveParams(def, seed, overrides);
  }
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-warning">
      <TriangleAlert className="size-4 shrink-0" /> <span>{children}</span>
    </span>
  );
}

function ParamField({ id, field, value, chosen, onChange, onReset }: {
  id: string;
  field: Field;
  value: unknown;
  chosen: boolean;
  onChange: (value: unknown) => void;
  onReset: () => void;
}) {
  const label = field.title ?? id;
  const numeric = field.type === "number" || field.type === "integer";
  const { minimum = 0, maximum = 100 } = field;
  const step = field.step ?? (field.type === "integer" || maximum - minimum > 20 ? 1 : 0.05);
  const shown = numeric ? `${Number(Number(value).toFixed(step < 1 ? 2 : 0))}${field.unit ? (field.unit === "°" ? "°" : ` ${field.unit}`) : ""}` : null;

  return (
    <div className="space-y-2.5" title={field.description}>
      <div className="flex h-6 items-center justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="flex items-center gap-1.5">
          {shown && <span className={`tabular-nums ${chosen ? "font-medium" : "text-muted-foreground"}`}>{shown}</span>}
          {chosen ? (
            <Button variant="ghost" size="icon-xs" aria-label={`Set ${label} back to auto`} title="Back to auto" onClick={onReset}><RotateCcw /></Button>
          ) : (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">auto</span>
          )}
        </span>
      </div>
      {numeric ? (
        <Slider aria-label={label} min={minimum} max={maximum} step={step} value={[Number(value)]} onValueChange={([v]) => onChange(v)} />
      ) : field.enum || field.type === "boolean" ? (
        <Select value={String(value)} onValueChange={(v) => onChange(field.enum ? v : v === "true")}>
          <SelectTrigger size="sm" className="w-full" aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(field.enum ?? ["true", "false"]).map((o) => (
              <SelectItem key={o} value={o}>{field.enum ? (field.labels?.[o] ?? o[0].toUpperCase() + o.slice(1)) : o === "true" ? "On" : "Off"}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input aria-label={label} className="h-8" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
