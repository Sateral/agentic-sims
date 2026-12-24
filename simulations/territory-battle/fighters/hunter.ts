import type { Fighter } from "./fighter";
import { nearest } from "./nearest";

/** Makes straight for the home of whoever has the most land. */
export const hunter: Fighter = {
  name: "Hunter",
  style: "Invades leaders",
  colors: { embers: 0xffcf5a, graphite: 0xf5d67f, bright: 0xf2b33d, dark: 0xf2b33d },
  darkText: true,
  twin: "rays",
  automatic: false,
  enter: (field) => nearest(field, () => field.distancesTo(field.strongestStart())),
};
