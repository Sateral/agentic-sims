import semibold from "@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-600-normal.woff2?url";
import extrabold from "@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff2?url";

let loading: Promise<void> | null = null;

/**
 * Loads the bundled fonts, so text looks the same on every machine instead of
 * depending on what is installed. Views use them by family name.
 */
export function loadFonts(): Promise<void> {
  loading ??= (async () => {
    const faces = [
      new FontFace("Bricolage Grotesque", `url(${semibold})`, { weight: "600" }),
      new FontFace("Bricolage Grotesque", `url(${extrabold})`, { weight: "800" }),
    ];
    for (const face of await Promise.all(faces.map((f) => f.load()))) document.fonts.add(face);
  })();
  return loading;
}
