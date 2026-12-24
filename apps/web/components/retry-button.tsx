"use client";

import { useActionState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import type { FormState } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";

/** Makes a video again, one way or another, and says so when that is not possible. */
export function RetryButton({ action, children }: { action: () => Promise<FormState>; children: React.ReactNode }) {
  const [state, submit, pending] = useActionState<FormState>(() => action(), {});
  return (
    <form action={submit} className="space-y-4">
      <Button variant="outline" size="sm" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} {children}
      </Button>
      {state.error && <p className="text-destructive">{state.error}</p>}
    </form>
  );
}
