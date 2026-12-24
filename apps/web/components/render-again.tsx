"use client";

import { useActionState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { renderAgain, type FormState } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";

export function RenderAgain({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState>(() => renderAgain(id), {});
  return (
    <form action={action} className="space-y-4">
      <Button variant="outline" size="sm" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Render again
      </Button>
      {state.error && <p className="text-destructive">{state.error}</p>}
    </form>
  );
}
