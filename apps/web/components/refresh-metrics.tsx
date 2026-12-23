"use client";

import { startTransition, useActionState, useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { measure } from "@/app/(dashboard)/analytics/actions";
import type { FormState } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";

/** Measures posts that are due when the page opens, and all of them on click. */
export function RefreshMetrics() {
  const [state, run, pending] = useActionState((_prev: FormState, force: boolean) => measure(force), {});
  useEffect(() => startTransition(() => run(false)), [run]);
  return (
    <>
      {state.error && <span className="max-w-md text-sm text-destructive">{state.error}</span>}
      <Button variant="outline" size="sm" disabled={pending} onClick={() => startTransition(() => run(true))}>
        <RefreshCw className={pending ? "animate-spin" : ""} /> {pending ? "Updating..." : "Refresh now"}
      </Button>
    </>
  );
}
