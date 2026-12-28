"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { animate } from "motion/react";
import { createEarth } from "@/lib/earth-gl";
import { CITIES, arc, arrive, cam, calm, flights, go, homeCity, link, resize, spring, subsolar, sun, timeIn, toView, vec, view, type LatLon, type Vec, type View } from "@/lib/scene";

const nameOf = (path: string) => (path === "/" ? "today" : path.slice(1).split("/")[0]) as View;

export function Earth() {
  const path = usePathname();
  const stars = useRef<HTMLCanvasElement>(null);
  const globe = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      sun.jump(Date.now() - 7 * 3_600_000); // a few hours of sunlight sweep past on arrival
      spring(sun, Date.now(), 2.2);
      arrive(nameOf(path));
    } else {
      go(nameOf(path));
      if (nameOf(path) !== "today") spring(sun, Date.now(), 1.2);
    }
  }, [path]);

  useEffect(() => {
    const [g, o] = [globe.current!, over.current!];
    const ctx = o.getContext("2d")!;
    let dirty = true;
    const earth = createEarth(g, innerWidth < 760, () => { dirty = true; });
    // The planet is soft enough to render below full resolution, which keeps drags smooth.
    let scale = 1, sharp = 1, quality = 1;
    const fit = () => {
      sharp = Math.min(devicePixelRatio, 2);
      scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(2_400_000 / (innerWidth * innerHeight))) * quality;
      g.width = innerWidth * scale; g.height = innerHeight * scale;
      o.width = innerWidth * sharp; o.height = innerHeight * sharp;
      drawStars(stars.current!, sharp);
      resize(); dirty = true;
    };
    fit();
    const mark = () => { dirty = true; };
    const offs = [...Object.values(cam), sun, link.grow].map((m) => m.on("change", mark));
    addEventListener("resize", fit);
    addEventListener("scroll", mark, { passive: true });

    // Leaning toward the mouse gives the planet depth.
    const lean = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || held || calm()) return;
      spring(cam.nudgeLon, (0.5 - e.clientX / innerWidth) * 5, 0.8);
      spring(cam.nudgeLat, (e.clientY / innerHeight - 0.5) * 3, 0.8);
    };
    addEventListener("pointermove", lean);

    /* Grab the planet and spin it. */
    let held: { x: number; y: number } | null = null;
    let trail: { t: number; x: number; y: number }[] = [];
    let back = 0;
    const perPx = () => 57.3 / cam.r.get();
    const down = (e: PointerEvent) => {
      const dy = e.clientY - cam.y.get() + shift();
      if (Math.hypot(e.clientX - cam.x.get(), dy) > cam.r.get()) return;
      g.setPointerCapture(e.pointerId);
      cam.lon.stop(); cam.lat.stop(); clearTimeout(back);
      held = { x: e.clientX, y: e.clientY }; trail = []; g.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      cam.lon.set(cam.lon.get() - (e.clientX - held.x) * perPx());
      cam.lat.set(Math.max(-75, Math.min(view === "timing" ? 125 : 75, cam.lat.get() + (e.clientY - held.y) * perPx())));
      held = { x: e.clientX, y: e.clientY };
      trail.push({ t: e.timeStamp, ...held });
      if (trail.length > 5) trail.shift();
    };
    const up = (e: PointerEvent) => {
      if (!held) return;
      held = null; g.style.cursor = "";
      const [a, b] = [trail[0], trail.at(-1)];
      if (a && b && b.t > a.t && e.timeStamp - b.t < 60 && !calm()) {
        const v = (-(b.x - a.x) / (b.t - a.t)) * 1000 * perPx();
        animate(cam.lon, cam.lon.get() + v * 0.5, { type: "spring", bounce: 0, visualDuration: 1.1, velocity: v });
      }
      back = window.setTimeout(() => go(view, 1.6), 6000); // drifts home once you let it be
    };
    g.addEventListener("pointerdown", down); g.addEventListener("pointermove", move);
    g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);

    const shift = () => (view === "today" ? scrollY * 0.7 : view === "timing" || view === "plan" ? scrollY : 0);
    // Slow graphics chip? Trade a little sharpness for smooth motion.
    let raf = 0, last = 0, slow = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!dirty && !flights.length) return void (last = 0);
      if (last) {
        if (now - last < 200) slow = now - last > 24 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 8 && quality > 0.5) {
          slow = -20; quality *= 0.8; scale *= 0.8;
          g.width = innerWidth * scale; g.height = innerHeight * scale;
        }
      }
      last = now;
      dirty = false;
      const lat = cam.lat.get() + cam.nudgeLat.get(), lon = cam.lon.get() + cam.nudgeLon.get() + cam.turn.get();
      const f = { x: cam.x.get(), y: cam.y.get() - shift(), r: cam.r.get(), lat, lon, glow: cam.glow.get() * (view === "today" ? Math.max(0.35, 1 - scrollY / innerHeight) : 1), sun: toView(vec(subsolar(sun.get())), lat, lon) };
      earth?.draw(f, scale);
      drawOver(ctx, f, sharp, now);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf); clearTimeout(back); offs.forEach((x) => x()); earth?.stop();
      removeEventListener("resize", fit); removeEventListener("scroll", mark); removeEventListener("pointermove", lean);
      g.removeEventListener("pointerdown", down); g.removeEventListener("pointermove", move);
      g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <div className="space" data-view={nameOf(path)} aria-hidden="true">
      <canvas ref={stars} className="stars" />
      <canvas ref={globe} className="globe" />
      <canvas ref={over} className="over" />
    </div>
  );
}

function drawStars(c: HTMLCanvasElement, k: number) {
  c.width = innerWidth * k; c.height = innerHeight * k;
  const x = c.getContext("2d")!;
  const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < 320; i++) {
    x.globalAlpha = 0.12 + rnd(i + 700) ** 3 * 0.85;
    x.fillStyle = rnd(i + 90) > 0.8 ? "#cfe0ff" : "#fff";
    x.beginPath(); x.arc(rnd(i) * c.width, rnd(i + 300) * c.height, (0.4 + rnd(i + 500) ** 4 * 1.1) * k, 0, 7); x.fill();
  }
}

type F = { x: number; y: number; r: number; lat: number; lon: number; glow: number };
function drawOver(c: CanvasRenderingContext2D, f: F, k: number, now: number) {
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, innerWidth, innerHeight);
  const place = (p: Vec) => { const q = toView(p, f.lat, f.lon); return { x: f.x + q[0] * f.r, y: f.y - q[1] * f.r, z: q[2], seen: q[2] > 0 || Math.hypot(q[0], q[1]) > 1 }; };
  c.lineCap = "round";

  const strand = (from: LatLon, to: LatLon, a: number, b: number, width: number) => {
    const pts = arc(from, to, 60).map(place);
    for (let i = Math.max(0, Math.floor(a * 60)); i < Math.min(60, b * 60); i++) {
      if (!pts[i].seen || !pts[i + 1].seen) continue;
      const heat = (i / 60 - a) / Math.max(0.01, b - a);
      c.strokeStyle = `rgba(${140 + heat * 115}, ${195 + heat * 55}, 255, ${heat * f.glow})`;
      c.lineWidth = width * (0.35 + heat * 0.65);
      c.beginPath(); c.moveTo(pts[i].x, pts[i].y); c.lineTo(pts[i + 1].x, pts[i + 1].y); c.stroke();
    }
  };
  const ring = (at: LatLon, t: number) => {
    const p = place(vec(at));
    if (p.z < 0.05) return;
    c.strokeStyle = `rgba(190, 225, 255, ${(1 - t) * 0.9})`; c.lineWidth = 2 * (1 - t) + 0.4;
    c.beginPath(); c.ellipse(p.x, p.y, 4 + t * 34, (4 + t * 34) * Math.max(0.35, p.z), 0, 0, 7); c.stroke();
  };

  c.globalCompositeOperation = "lighter";
  if (view === "people" && link.to && link.grow.get() > 0.01) {
    const g = link.grow.get();
    strand(homeCity().at, link.to, -0.6, g, 2.6);
    if (g > 0.92) { const p = place(vec(link.to)); if (p.z > 0) { dot(c, p.x, p.y, 5); c.fillStyle = "#fff"; c.font = `600 14px ${FONT}`; c.textBaseline = "middle"; c.fillText(link.name, p.x + 14, p.y); } }
  }
  for (let i = flights.length - 1; i >= 0; i--) {
    const fl = flights[i];
    const t = (now - fl.start) / fl.ms;
    if (t < 0) continue;
    if (t > 1.7) { flights.splice(i, 1); continue; }
    const e = Math.min(1, t); const head = e * e * (3 - 2 * e);
    strand(fl.from, fl.to, Math.max(head - 0.5, (t - 1) * 1.4 + 0.5 * Number(t > 1)), t > 1 ? 1 : head, 3);
    if (t > 0.94) ring(fl.to, Math.min(1, (t - 0.94) / 0.76));
  }
  c.globalCompositeOperation = "source-over";

  if (view !== "today" && view !== "people" && view !== "timing") return;
  const home = homeCity();
  const busy: { x: number; y: number }[] = [];
  c.textBaseline = "middle";
  for (const city of [home, ...CITIES.filter((x) => x.name !== home.name)]) {
    if (view !== "today" && city !== home) continue;
    const p = place(vec(city.at));
    if (p.z < 0.12) continue;
    c.globalAlpha = Math.min(1, (p.z - 0.12) * 5) * Math.max(0, f.glow * 1.6 - 0.6);
    dot(c, p.x, p.y, city === home ? 5 : 3.2);
    // Skip a label that would sit on another one.
    if (busy.some((b) => Math.abs(b.y - p.y) < 34 && Math.abs(b.x - p.x) < 128) || p.x > innerWidth - 90) continue;
    busy.push(p);
    c.shadowColor = "rgba(0,0,0,.85)"; c.shadowBlur = 7;
    c.fillStyle = "#fff"; c.font = `600 14px ${FONT}`;
    c.fillText(city === home ? "You" : city.name, p.x + 13, p.y - 7);
    c.fillStyle = "rgba(255,255,255,.85)"; c.font = `500 13px ${FONT}`;
    c.fillText(timeIn(city.zone, sun.get()), p.x + 13, p.y + 10);
    c.shadowBlur = 0;
  }
  c.globalAlpha = 1;
}
const FONT = `-apple-system, "SF Pro Text", Inter, "Segoe UI", sans-serif`;
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 4);
  g.addColorStop(0, "rgba(160,210,255,.75)"); g.addColorStop(1, "rgba(110,180,255,0)");
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 4, 0, 7); c.fill();
  c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}
