"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { YouTubeIcon } from "./youtube-icon";
import { postToYouTube, type FormState } from "@/app/(dashboard)/renders/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function PostForm({ renderId, defaultTitle }: { renderId: string; defaultTitle: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(postToYouTube.bind(null, renderId), {});
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" defaultValue={defaultTitle} maxLength={100} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" rows={2} placeholder="Optional" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select name="privacy" defaultValue="private">
          <SelectTrigger className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="private">Private</SelectItem>
            <SelectItem value="unlisted">Unlisted</SelectItem>
            <SelectItem value="public">Public</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <YouTubeIcon />}
          {pending ? "Starting..." : "Post to YouTube"}
        </Button>
        {state.error && <span className="text-sm text-destructive">{state.error}</span>}
      </div>
    </form>
  );
}
