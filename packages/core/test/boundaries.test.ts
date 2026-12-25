import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SHARED } from "../src/version";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** What each part may import from the others (tests are exempt). ARCHITECTURE.md explains the direction. */
const MAY_IMPORT: Record<string, string[]> = {
  "packages/core": [],
  "packages/audio": ["packages/core"],
  "packages/tunes": ["packages/core"],
  "packages/drawing": ["packages/core"],
  "packages/casting": ["packages/core"],
  "packages/player": ["packages/core", "packages/audio", "simulations"],
  "packages/renderer": ["packages/core", "packages/casting", "packages/audio", "packages/player", "simulations"],
  "packages/review": ["packages/core", "packages/casting", "packages/renderer"],
  "packages/db": [],
  "packages/platforms": [],
  "packages/storage": [],
  "packages/services": ["packages/core", "packages/db", "packages/platforms", "packages/storage"],
  "packages/worker": ["packages/core", "packages/renderer"],
  "apps/web": ["packages/core", "packages/casting", "packages/player", "packages/services", "simulations"],
  simulations: ["packages/core", "packages/drawing", "packages/tunes"],
};

/** The part a file belongs to, such as "packages/core" or "simulations". */
function partOf(file: string): string {
  return folderOf(file).replace(/^simulations\/.*/, "simulations");
}

function folderOf(file: string): string {
  return relative(ROOT, file).split(/[\\/]/).slice(0, 2).join("/");
}

/** Every path a source file imports, exports from, or globs. */
function importsOf(file: string): string[] {
  const code = readFileSync(file, "utf8").replace(/\/\*.*?\*\//gs, ""); // comments may talk about where something comes from
  return [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\.glob(?:<[^(]*>)?\(\s*)["']([^"']+)["']/g)].map((m) => m[1]);
}

const files = globSync(["apps/*/**/*.{ts,tsx}", "packages/*/src/**/*.ts", "simulations/*/**/*.ts"], {
  cwd: ROOT,
  exclude: (path) => /(^|[\\/])(node_modules|\.next)$/.test(path),
}).map((f) => resolve(ROOT, f));

test("parts only import what ARCHITECTURE.md allows", () => {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const from = partOf(file);
    seen.add(from);
    for (const path of importsOf(file)) {
      const to = path.startsWith("@reels/")
        ? `packages/${path.split("/")[1]}`
        : path.startsWith(".")
          ? partOf(resolve(dirname(file), path))
          : null;
      if (to && to !== from && !MAY_IMPORT[from]?.includes(to)) problems.push(`${relative(ROOT, file)} imports ${path}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.deepEqual([...seen].sort(), Object.keys(MAY_IMPORT).sort(), "every part needs an entry in MAY_IMPORT");
});

test("a video's code version covers everything that draws it or plays it", () => {
  const needed = new Set(["packages/player"]);
  for (const part of needed) for (const next of MAY_IMPORT[part]) needed.add(next); // grows while it runs
  for (const next of MAY_IMPORT.simulations) needed.add(next);
  needed.delete("simulations"); // each has its own folder in its own version
  const missing = [...needed].filter((part) => !SHARED.includes(`${part}/src`));
  assert.deepEqual(missing, [], "add these to SHARED in packages/core/src/version.ts");
});

test("every package lists what it imports, or the dashboard fails to install on Vercel", () => {
  const problems = new Set<string>();
  for (const file of files) {
    const folder = folderOf(file);
    const { name: own, dependencies = {} } = JSON.parse(readFileSync(resolve(ROOT, folder, "package.json"), "utf8"));
    for (const path of importsOf(file)) {
      const name = path.split("/").slice(0, path.startsWith("@") ? 2 : 1).join("/");
      if (!/^(\.|node:|@\/)/.test(path) && name !== own && !(name in dependencies)) problems.add(`${folder} imports ${name}`);
    }
  }
  assert.deepEqual([...problems], []);
});

test("simulations never import each other", () => {
  const problems = files
    .filter((file) => partOf(file) === "simulations")
    .flatMap((file) =>
      importsOf(file)
        .filter((path) => path.startsWith(".") && folderOf(resolve(dirname(file), path)) !== folderOf(file))
        .map((path) => `${relative(ROOT, file)} imports ${path}`),
    );
  assert.deepEqual(problems, []);
});

test("simulation logic never imports pixi.js, so it runs without a browser", () => {
  const problems = files.filter((f) => partOf(f) === "simulations" && /^import (?!type\b).*["']pixi\.js["']/m.test(readFileSync(f, "utf8")));
  assert.deepEqual(problems.map((f) => relative(ROOT, f)), []);
});

test("simulations use the shared maths, so a seed plays out the same in Node and in every browser", () => {
  const inexact = /\bMath\.(a?(sin|cos|tan)h?|atan2|expm?1?|pow|log(1p|2|10)?|hypot|cbrt)\b/;
  // view.ts only draws: there the last digit of a sine changes nothing anyone can see.
  const problems = files.filter((f) => partOf(f) === "simulations" && !/[\\/]view\.ts$/.test(f) && inexact.test(readFileSync(f, "utf8")));
  assert.deepEqual(problems.map((f) => relative(ROOT, f)), []);
});
