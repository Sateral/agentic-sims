import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Code every simulation's picture and sound depends on. The renderer only encodes, so it is not part of this. */
export const SHARED = ["packages/core/src", "packages/audio/src", "packages/drawing/src", "packages/player/src", "packages/player/index.html", "packages/tunes/src"];


/**
 * A version for each simulation: a hash of its folder and the shared code. The dashboard stores it with a
 * recipe and the worker compares it with its own, so a video is never made by other code than was previewed.
 * Changing one simulation leaves the versions of the others alone.
 */
export function engineVersions(root: string): Record<string, string> {
  const shared = SHARED.map((path) => hashOf(root, path)).join();
  const folders = readdirSync(join(root, "simulations"), { withFileTypes: true }).filter((e) => e.isDirectory());
  return Object.fromEntries(
    folders.map(({ name }) => [name, createHash("sha256").update(shared).update(hashOf(root, `simulations/${name}`)).digest("hex").slice(0, 12)]),
  );
}

/** Hash of a file, or of every file in a folder with its name. */
function hashOf(root: string, path: string): string {
  const hash = createHash("sha256");
  const add = (p: string) => {
    const content = readFileSync(join(root, p));
    // Git on Windows may check text files out with other line endings. Like git, a NUL byte means binary.
    hash.update(p).update("\0").update(content.includes(0) ? content : content.toString("latin1").replaceAll("\r\n", "\n"), "latin1").update("\0");
  };
  const walk = (dir: string) => {
    const entries = readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      if (e.name.endsWith(".md")) continue; // what people read cannot change a video
      if (e.isDirectory()) walk(`${dir}/${e.name}`);
      else add(`${dir}/${e.name}`);
    }
  };
  if (path.endsWith(".html")) add(path);
  else walk(path);
  return hash.digest("hex");
}
