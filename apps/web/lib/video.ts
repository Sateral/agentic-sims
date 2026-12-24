import "server-only";
import { existsSync } from "node:fs";
import type { Render } from "@reels/services";

/**
 * Videos live on the machine that rendered them. The local dashboard can play them; a hosted
 * dashboard (Vercel) cannot, so pages show a placeholder there instead of a broken player.
 */
export function videoOnThisMachine(r: Pick<Render, "status" | "filePath">): boolean {
  return r.status === "done" && Boolean(r.filePath) && existsSync(r.filePath!);
}
