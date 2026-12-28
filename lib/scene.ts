/**
 * The Earth behind every screen. Screens never touch the canvas: they call the
 * functions here ("look at Berlin", "make it 7:45 AM") and springs do the rest.
 */
import { animate, motionValue, type MotionValue } from "motion/react";

export type LatLon = [lat: number, lon: number];
export type City = { name: string; at: LatLon; zone: string };
export type View = "today" | "timing" | "plan" | "results" | "research" | "people";

export const CITIES: City[] = [
  { name: "New Delhi", at: [28.6, 77.2], zone: "Asia/Kolkata" },
  { name: "Bengaluru", at: [13, 77.6], zone: "Asia/Kolkata" },
  { name: "Dubai", at: [25.2, 55.3], zone: "Asia/Dubai" },
  { name: "Singapore", at: [1.35, 103.8], zone: "Asia/Singapore" },
  { name: "Tokyo", at: [35.7, 139.7], zone: "Asia/Tokyo" },
  { name: "Sydney", at: [-33.9, 151.2], zone: "Australia/Sydney" },
  { name: "London", at: [51.5, -0.1], zone: "Europe/London" },
  { name: "Berlin", at: [52.5, 13.4], zone: "Europe/Berlin" },
  { name: "Lagos", at: [6.5, 3.4], zone: "Africa/Lagos" },
  { name: "Nairobi", at: [-1.3, 36.8], zone: "Africa/Nairobi" },
  { name: "New York", at: [40.7, -74], zone: "America/New_York" },
  { name: "San Francisco", at: [37.8, -122.4], zone: "America/Los_Angeles" },
  { name: "São Paulo", at: [-23.5, -46.6], zone: "America/Sao_Paulo" },
];

/** Minutes east of UTC for a zone right now. */
function offsetOf(zone?: string) {
  const now = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const read = (z: string) => Date.parse(`${now.toLocaleString("en-US", { timeZone: z })} UTC`);
  return zone ? (read(zone) - read("UTC")) / 60_000 : -now.getTimezoneOffset();
}
/** "You" on the map: the listed city that shares the viewer's clock, else their time zone's longitude. */
export function findHome(): City {
  const mine = offsetOf();
  return CITIES.find((c) => offsetOf(c.zone) === mine) ?? { name: "You", at: [20, mine / 4], zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
const formats = new Map<string, Intl.DateTimeFormat>();
export function timeIn(zone: string, ts: number) {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }));
  return formats.get(zone)!.format(ts);
}

/* ---------- live values, all springs ---------- */
const v = (n: number) => motionValue(n);
export const cam = { x: v(0), y: v(0), r: v(1), lat: v(0), lon: v(0), glow: v(0), nudgeLat: v(0), nudgeLon: v(0), turn: v(0) }; // turn: extra spin while you turn the days on Plan
export const sun = v(0); // timestamp the sunlight belongs to
export const link = { to: null as LatLon | null, name: "", grow: v(0) }; // the arc on People
export type Flight = { from: LatLon; to: LatLon; start: number; ms: number };
export const flights: Flight[] = [];

export const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export function spring(value: MotionValue<number>, to: number, seconds = 0.9, velocity?: number) {
  if (calm()) return void value.jump(to);
  animate(value, to, { type: "spring", bounce: 0, visualDuration: seconds, ...(velocity === undefined ? {} : { velocity }) });
}

/* ---------- where the camera sits for each screen ---------- */
export let view: View = "today";
let home: City | null = null;
export const homeCity = () => (home ??= findHome());

/** The planet on Best time, shared with the ring drawn around it. */
export function dialSpot(w: number, h: number) {
  if (w <= 960) { const r = Math.min(w * 0.275, 150); return { x: w / 2, y: 74 + r * 1.62, r }; }
  return { x: w * 0.72, y: h * 0.54, r: Math.min(h * 0.265, w * 0.165) };
}
/** The planet on Plan, and the path the days take around it. */
export function orbitSpot(w: number, h: number) {
  if (w < 760) return { x: w / 2, y: Math.max(230, h * 0.33), r: w * 0.25, rx: w * 0.82, ry: 74 };
  return { x: w / 2, y: Math.max(300, h * 0.4), r: Math.min(h * 0.2, w * 0.15), rx: Math.min(w * 0.42, 640), ry: Math.max(84, h * 0.13) };
}
function framing(name: View, w: number, h: number) {
  const phone = w < 760;
  const [lat, lon] = homeCity().at;
  if (name === "today" || (name as string) === "login") {
    const r = Math.max(h * 0.76, w * 0.43);
    return { x: w / 2, y: h * (phone ? 0.3 : 0.35) + r, r, lat: lat - 42, lon: lon - 4, glow: 1 };
  }
  // From above the North Pole sunlight turns clockwise, like a clock hand. You are at the top, so noon is too.
  if (name === "timing") return { ...dialSpot(w, h), lat: 106, lon: lon + 180, glow: 1 };
  if (name === "people") return phone
    ? { x: w / 2, y: h * 0.165, r: w * 0.62, lat: 15, lon, glow: 0.55 }
    : { x: w * 0.73, y: h * 0.54, r: Math.min(h * 0.4, w * 0.25), lat: 15, lon, glow: 1 };
  if (name === "plan") { const { x, y, r } = orbitSpot(w, h); return { x, y, r, lat: 14, lon, glow: 1 }; }
  if (name === "results") return { x: w * 0.5, y: h * 0.62 + w * 0.95, r: w * 0.95, lat: lat - 55, lon: lon + 20, glow: 0.7 };
  return { x: w * -0.02, y: h * 0.66, r: Math.max(h * 0.62, w * 0.36), lat: 10, lon: lon + 30, glow: phone ? 0.4 : 0.75 };
}
const near = (from: number, to: number) => from + ((((to - from) % 360) + 540) % 360) - 180; // shortest way round

export function go(name: View, seconds = 1.1) {
  view = name;
  const f = framing(name, innerWidth, innerHeight);
  spring(cam.x, f.x, seconds); spring(cam.y, f.y, seconds); spring(cam.r, f.r, seconds);
  spring(cam.lat, f.lat, seconds); spring(cam.lon, near(cam.lon.get(), f.lon), seconds); spring(cam.glow, f.glow, seconds);
  if (name !== "people") spring(link.grow, 0, 0.3);
  cam.turn.jump(near(0, cam.turn.get())); spring(cam.turn, 0, seconds);
}
export function resize() {
  const f = framing(view, innerWidth, innerHeight);
  cam.x.jump(f.x); cam.y.jump(f.y); cam.r.jump(f.r);
}
/** First paint: the planet rises into view. */
export function arrive(name: View) {
  const f = framing(name, innerWidth, innerHeight);
  cam.x.jump(f.x); cam.y.jump(f.y + innerHeight * 0.45); cam.r.jump(f.r * 0.94);
  cam.lat.jump(f.lat - 16); cam.lon.jump(f.lon - 50); cam.glow.jump(0);
  go(name, 1.7);
}
export function face(at: LatLon) {
  spring(cam.lat, at[0]); spring(cam.lon, near(cam.lon.get(), at[1]));
}
/** Turn to show both ends, and draw an arc from you to them. */
export function connect(to: LatLon | null, name = "") {
  link.to = to; link.name = name;
  link.grow.jump(0);
  if (!to) return;
  const [a, b] = homeCity().at;
  const lon = near(b, to[1]);
  face([(a + to[0]) / 2 - 6, (b + lon) / 2]);
  spring(link.grow, 1, 1.1);
}
/** Send a light from you to every city given. */
export function launch(to: LatLon[], ms = 1500) {
  if (calm()) return;
  const start = performance.now();
  to.forEach((t, i) => flights.push({ from: homeCity().at, to: t, start: start + i * 70, ms }));
}

/* ---------- geometry ---------- */
const RAD = Math.PI / 180;
export type Vec = [number, number, number];
export const vec = ([lat, lon]: LatLon): Vec => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
/** Earth space to view space: x right, y up, z toward you. */
export function toView([x, y, z]: Vec, lat: number, lon: number): Vec {
  const [s, c, sl, cl] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)];
  const x1 = x * cl - z * sl;
  const z1 = x * sl + z * cl;
  return [x1, y * c - z1 * s, y * s + z1 * c];
}
/** Where on Earth the sun is directly overhead. */
export function subsolar(ts: number): LatLon {
  const d = new Date(ts);
  const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const day = (ts - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86_400_000;
  return [-23.44 * Math.cos(((day + 10) / 365.25) * 2 * Math.PI), (12 - hours) * 15];
}
/** Points along the great circle from a to b, lifted off the ground in the middle. */
export function arc(a: LatLon, b: LatLon, n: number): Vec[] {
  const [p, q] = [vec(a), vec(b)];
  const w = Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) || 1e-4;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const [k0, k1] = [Math.sin((1 - t) * w) / Math.sin(w), Math.sin(t * w) / Math.sin(w)];
    const up = 1 + Math.sin(t * Math.PI) * Math.min(0.32, w * 0.2);
    return [0, 1, 2].map((k) => (p[k] * k0 + q[k] * k1) * up) as Vec;
  });
}
