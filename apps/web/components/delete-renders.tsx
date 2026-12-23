"use client";

import { useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { deleteRender, deleteFailedRenders, type FormState } from "@/app/(dashboard)/renders/actions";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

function ConfirmDelete({ title, description, onDelete, children }: {
  title: string;
  description: string;
  onDelete: () => Promise<FormState>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const confirm = () =>
    start(async () => {
      const result = await onDelete();
      setError(result?.error);
      if (!result?.error) setOpen(false);
    });

  return (
    <AlertDialog open={open} onOpenChange={(next) => { setOpen(next); setError(undefined); }}>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DeleteRender({ id, status, published, leavePage = false }: {
  id: string;
  status: string;
  published: boolean;
  /** Go back to the list afterwards, for the render's own page. */
  leavePage?: boolean;
}) {
  const description = published
    ? "The video file is deleted from your PC and it leaves this list. The post stays online, and its views stay in Analytics."
    : status === "rendering"
      ? "The render stops and disappears from this list."
      : status === "done"
        ? "The video file is deleted from your PC. This cannot be undone."
        : "It disappears from this list.";
  return (
    <ConfirmDelete title="Delete this render?" description={description} onDelete={() => deleteRender(id, leavePage)}>
      {leavePage ? (
        <Button variant="outline" size="sm"><Trash2 /> Delete</Button>
      ) : (
        <Button variant="ghost" size="icon-sm" aria-label="Delete render" className="text-muted-foreground hover:text-destructive"><Trash2 /></Button>
      )}
    </ConfirmDelete>
  );
}

export function DeleteFailedRenders({ count }: { count: number }) {
  return (
    <ConfirmDelete title={`Delete ${count} failed render${count === 1 ? "" : "s"}?`} description="They disappear from this list." onDelete={deleteFailedRenders}>
      <Button variant="outline" size="sm"><Trash2 /> Clear failed ({count})</Button>
    </ConfirmDelete>
  );
}
