type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

// Sky top, sky horizon, far hill, near hill at key moments of the day.
// Tops stay dark enough for white text at every hour.
const KEYS: [min: number, ...colors: RGB[]][] = (
  [
    [0, "#070d24", "#1c2c5c", "#15234a", "#0c1531"],
    [290, "#0b1434", "#32427f", "#1d2c5a", "#101b3d"],
    [365, "#2c3f86", "#f0a083", "#6a5a8c", "#2f3468"],
    [440, "#2363ab", "#f7d3a6", "#6f8fae", "#2b5478"],
    [600, "#1a67b8", "#a5d4f3", "#6ba2c6", "#1f5a82"],
    [900, "#1b66b4", "#b9dcf1", "#719fbd", "#245a7e"],
    [1030, "#2a5a9e", "#fbc98c", "#a07f88", "#41486f"],
    [1110, "#382f70", "#f2785c", "#75457a", "#33265a"],
    [1180, "#161b48", "#5b4482", "#33306a", "#181c43"],
    [1440, "#070d24", "#1c2c5c", "#15234a", "#0c1531"],
  ] as [number, string, string, string, string][]
).map(([m, ...c]) => [m, ...c.map(hex)]);

export function skyAt(min: number) {
  const m = ((min % 1440) + 1440) % 1440;
  const i = KEYS.findIndex((k, n) => m >= k[0] && m <= KEYS[n + 1][0]);
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const t = (m - a[0]) / (b[0] - a[0]);
  const mix = (n: 1 | 2 | 3 | 4) => {
    const [x, y] = [a[n] as RGB, b[n] as RGB];
    return `rgb(${x.map((v, k) => Math.round(v + (y[k] - v) * t)).join(" ")})`;
  };
  return { top: mix(1), low: mix(2), far: mix(3), near: mix(4) };
}

export const SUNRISE = 360;
export const SUNSET = 1110;
/** 0 at the horizon, 1 at its highest. Negative means below the horizon. */
export const sunHeight = (min: number) => Math.sin(((min - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI);
/** 0 in daylight, 1 in full night. */
export const nightness = (min: number) => Math.min(1, Math.max(0, min < 720 ? (380 - min) / 90 : (min - 1100) / 90));
