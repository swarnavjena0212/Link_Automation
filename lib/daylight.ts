const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// Colour of the light through the day: indigo night, orange dawn, blue day, coral dusk.
const LIGHT: [min: number, rgb: number[]][] = (
  [[0, "#5e5ce6"], [300, "#6d63e8"], [400, "#ff9330"], [530, "#ffb01f"], [680, "#2f95ff"], [940, "#2f95ff"], [1060, "#ff9a3c"], [1140, "#ff5f6d"], [1260, "#7a5fe6"], [1440, "#5e5ce6"]] as [number, string][]
).map(([m, c]) => [m, hex(c)]);

export function lightAt(min: number) {
  const m = Math.min(1439.9, Math.max(0, min));
  const i = LIGHT.findIndex((k, n) => m >= k[0] && m < LIGHT[n + 1][0]);
  const [[m0, a], [m1, b]] = [LIGHT[i], LIGHT[i + 1]];
  const t = (m - m0) / (m1 - m0);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(" ")})`;
}
/** 0 in daylight, 1 at night, easing between the two around 6 AM and 7 PM. */
export const nightAt = (min: number) => Math.min(1, Math.max(0, min < 720 ? (400 - min) / 90 : (min - 1100) / 90));
