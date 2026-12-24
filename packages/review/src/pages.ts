import { chromium } from "playwright";
import type { PictureStats } from "./picture";
import { PITCH, pitchRow, type SoundStats } from "./sound";
import { SAMPLES } from "@reels/casting";
import type { Story } from "./story";

const INK = "#191919";
const MUTED = "#666666";
const GRID = "#e7e7e7";
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"];

const STYLE = `
  * { box-sizing: border-box; margin: 0; }
  body { font: 15px/1.35 Arial, sans-serif; color: ${INK}; background: #fff; padding: 20px; width: max-content; }
  h1 { font-size: 21px; margin-bottom: 4px; }
  p { color: ${MUTED}; margin-bottom: 14px; }
  .row { display: flex; gap: 10px; margin-bottom: 14px; }
  .row > b { width: 150px; font-size: 16px; }
  figure { position: relative; }
  figure img { display: block; border: 1px solid ${GRID}; }
  figcaption { font-weight: bold; margin-top: 3px; }
  figcaption span { font-weight: normal; color: ${MUTED}; }
  .cover { position: absolute; border: 2px dashed #e0218a; background: #e0218a22; color: #e0218a; font-size: 12px; padding: 3px; }
  svg text { font: 14px Arial, sans-serif; fill: ${MUTED}; }
  svg .name { font-weight: bold; fill: ${INK}; }
`;

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title: string, note: string, body: string) => `<style>${STYLE}</style><h1>${escape(title)}</h1><p>${escape(note)}</p>${body}`;
const src = (jpeg: Buffer) => `data:image/jpeg;base64,${jpeg.toString("base64")}`;

/** Turns pages into JPEGs, all in one browser. */
export async function shoot(pages: { html: string; file: string }[]): Promise<void> {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 600, height: 400 } });
    for (const { html, file } of pages) {
      await tab.setContent(html);
      await tab.locator("body").screenshot({ path: file, type: "jpeg", quality: 88 });
    }
  } finally {
    await browser.close();
  }
}

export interface Still {
  image: Buffer;
  time: number;
  note?: string;
}

/** Roughly what the apps draw over a video: the caption at the bottom and the buttons on the right. */
const APP_COVER = [
  { left: 0, top: 0.83, width: 1, height: 0.17, label: "app caption" },
  { left: 0.86, top: 0.47, width: 0.14, height: 0.36, label: "app buttons" },
];

export function stillsPage(title: string, note: string, rows: { name?: string; stills: Still[]; width: number }[], cover = false): string {
  const figure = ({ image, time, note }: Still, width: number, i: number) => {
    const covers = cover && i === 0
      ? APP_COVER.map((c) => `<div class="cover" style="left:${c.left * 100}%;top:${c.top * 100}%;width:${c.width * 100}%;height:${c.height * 100}%">${c.label}</div>`).join("")
      : "";
    return `<figure><div style="position:relative"><img src="${src(image)}" width="${width}">${covers}</div><figcaption style="width:${width}px">${time.toFixed(time % 1 ? 2 : 0)} s <span>${escape(note ?? "")}</span></figcaption></figure>`;
  };
  return page(title, note, rows.map((r) => `<div class="row">${r.name ? `<b>${escape(r.name)}</b>` : ""}${r.stills.map((s, i) => figure(s, r.width, i)).join("")}</div>`).join(""));
}

const LEFT = 60;
const WIDTH = 1240;
const RIGHT = 200;
/** Width of the map from `pitchMap`. */
export const PITCH_COLUMNS = WIDTH / 2;

function pitchCanvas(map: Uint8Array, height: number): string {
  return `<canvas width="${PITCH_COLUMNS}" height="${PITCH.rows}" style="width:${WIDTH}px;height:${height}px;mix-blend-mode:multiply"></canvas><script>
    const map = Uint8Array.from(atob("${Buffer.from(map).toString("base64")}"), (c) => c.charCodeAt(0));
    const ctx = document.querySelector("canvas").getContext("2d");
    const image = ctx.createImageData(${PITCH_COLUMNS}, ${PITCH.rows});
    map.forEach((v, i) => image.data.set([255 - v, 255 - v * 0.8, 255 - v * 0.45, 255], i * 4));
    ctx.putImageData(image, 0, 0);
  </script>`;
}

/** Everything measured, on one shared time axis. */
export function chartsPage(title: string, seconds: number, picture: PictureStats, sound: SoundStats | null, pitch: Uint8Array | null, story: Story | null): string {
  const x = (t: number) => LEFT + (t / seconds) * WIDTH;
  const ticks = Array.from({ length: Math.floor(seconds / 2) + 1 }, (_, i) => i * 2);
  const chart = (name: string, height: number, inner: string, labels: [number, string][] = []) => `
    <svg width="${LEFT + WIDTH + RIGHT}" height="${height + 48}" style="display:block">
      <text class="name" x="0" y="14">${escape(name)}</text>
      <g transform="translate(0 22)">
        ${ticks.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${height}" stroke="${GRID}"/><text x="${x(t)}" y="${height + 17}" text-anchor="middle">${t}</text>`).join("")}
        ${labels.map(([y, label]) => `<line x1="${LEFT}" x2="${LEFT + WIDTH}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${LEFT - 6}" y="${y + 5}" text-anchor="end">${label}</text>`).join("")}
        ${inner}
      </g>
    </svg>`;
  const line = (points: [number, number][], color: string, width = 2) =>
    `<polyline fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" points="${points.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}"/>`;
  const bars = (values: number[], height: number, top: number) =>
    values.map((v, s) => `<rect x="${x(s) + 1}" width="${Math.max(1, x(Math.min(s + 1, seconds)) - x(s) - 2)}" y="${height * (1 - Math.min(1, v / top))}" height="${height * Math.min(1, v / top)}" fill="${SERIES[0]}"/>`).join("");
  const percent = (v: number) => `${+(v * 100).toFixed(1)}%`;
  const barChart = (name: string, values: number[], floor: number) => {
    const top = Math.max(floor, ...values);
    return chart(name, 90, bars(values, 90, top), [[0, percent(top)], [90, "0"]]);
  };

  const parts: string[] = [];
  if (story && story.standings.length > 0) parts.push(standingsChart());
  parts.push(barChart("Share of the screen where something changes, per second", picture.touched, 0.05));
  parts.push(barChart("Share of the screen that blinks, per second", picture.flash, 0.02));
  if (sound) {
    const y = (db: number) => 90 * Math.min(1, Math.max(0, -db / 50));
    const hits = sound.onsets.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="94" y2="102" stroke="${INK}"/>`).join("");
    parts.push(chart("Loudness in dB, with a mark under every hit or note", 102, line(sound.level.map((db, i) => [x((i + 0.5) / 10), y(db)]), SERIES[0]) + hits, [[0, "0"], [45, "-25"], [90, "-50"]]));
  }
  if (pitch) {
    const H = 2 * PITCH.rows;
    const labels = [100, 200, 500, 1000, 2000, 5000].map((hz): [number, string] => [2 * pitchRow(hz), hz < 1000 ? `${hz}` : `${hz / 1000}k`]);
    parts.push(chart("Pitch in Hz: darker is stronger", H, `<foreignObject x="${LEFT}" y="0" width="${WIDTH}" height="${H}">${pitchCanvas(pitch, H)}</foreignObject>`, labels));
  }
  return page(title, "Seconds run from left to right in every chart.", parts.join(""));

  function standingsChart(): string {
    const { standings, turns } = story!;
    // Once one is left, the score may shoot up. That must not squash the part that was still a contest.
    const contest = standings.filter((now) => now.length === 1 || now.filter((s) => !s.out).length > 1);
    const top = Math.max(0.1, ...contest.flat().map((s) => s.score));
    const H = 240;
    const y = (score: number) => 30 + (H - 30) * (1 - Math.min(1, score / top));
    const names = standings[0].map((s) => s.name);
    const colorOf = (k: number) => {
      const { color } = standings[0][k];
      return color === undefined ? SERIES[k % SERIES.length] : `#${color.toString(16).padStart(6, "0")}`;
    };
    const ends = names.map((name, k) => {
      const gone = standings.findIndex((s) => s[k].out);
      const until = gone < 0 ? standings.length : gone;
      return { name, k, until, y: y(standings[until - 1]?.[k].score ?? 0), out: gone >= 0 };
    });
    // Push labels apart where lines end close together.
    const labels = [...ends].sort((a, b) => a.y - b.y).map((e) => ({ ...e, at: e.y }));
    labels.forEach((l, i) => (l.at = Math.min(H - 18 * (labels.length - 1 - i), Math.max(l.at, i > 0 ? labels[i - 1].at + 18 : 0))));
    return chart(
      names.length > 1 ? "Who is winning (numbers mark the turns listed in the report)" : names[0],
      H,
      turns.map((t, i) => `<line x1="${x(t.time)}" x2="${x(t.time)}" y1="20" y2="${H}" stroke="${INK}" stroke-dasharray="3 4"/>${names.length > 1 ? `<text x="${x(t.time)}" y="14" text-anchor="middle">${i + 1}</text>` : ""}`).join("") +
        ends.map((e) => {
          // Contestants keep their colour from the video. An outline keeps pale ones readable.
          const points = standings.slice(0, e.until).map((s, i): [number, number] => [x(i / SAMPLES), y(s[e.k].score)]);
          return line(points, INK, 5) + line(points, colorOf(e.k), 3);
        }).join("") +
        labels.map((l) => `<circle cx="${LEFT + WIDTH + 14}" cy="${l.at}" r="6" fill="${colorOf(l.k)}" stroke="${INK}"/><text class="name" x="${LEFT + WIDTH + 24}" y="${l.at + 5}">${escape(l.name)}${l.out ? " (out)" : ""}</text>`).join(""),
      [[y(top), percent(top)], [H, "0"]],
    );
  }
}
