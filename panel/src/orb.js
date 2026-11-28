// Dotted orbs: a small sphere of dots that turns while an agent works.
// Our own drawing (idea after the ThinkingOrbs README, logged in
// docs/CLEANROOM.md). One shared animation loop for every orb on screen; it
// stops when no orb is visible, the page is hidden, or motion is reduced.
//
//   attachOrb(canvas, kind)  kind: "working" | "tool" | "waiting" | "idle"
//   The dot colour is the canvas's CSS `color`, so every look can tint it.

const N = 72;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const POINTS = Array.from({ length: N }, (_, i) => {
  const y = 1 - (i / (N - 1)) * 2;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(GOLDEN * i) * r, y, Math.sin(GOLDEN * i) * r];
});

const orbs = new Set();
let raf = 0;
let angle = 0.6;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const still = () => reduced() || document.hidden || document.body?.dataset.lite === "1";

function rgb(color) {
  const m = /rgba?\(([^)]+)\)/.exec(color || "");
  if (!m) return [242, 242, 243];
  return m[1].split(",").slice(0, 3).map((n) => Number(n.trim()) || 0);
}

/** Draw one frame of an orb. Pure apart from the canvas. */
export function drawOrb(ctx, size, kind, a, color) {
  const [r, g, b] = color;
  ctx.clearRect(0, 0, size, size);
  const tilt = 0.45;
  const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
  const pts = POINTS.map(([x, y, z]) => {
    const x1 = x * ca + z * sa;
    const z1 = -x * sa + z * ca;
    return [x1, y * ct - z1 * st, y * st + z1 * ct];
  }).sort((p, q) => p[2] - q[2]);
  const rad = size * 0.4;
  for (const [x, y, z] of pts) {
    const near = (z + 1) / 2;
    let alpha = kind === "idle" ? 0.08 + near * 0.35 : 0.12 + near * 0.8;
    // "tool": a bright band sweeps the front of the sphere.
    if (kind === "tool" && Math.abs(x) < 0.16 && z > -0.2) alpha = 1;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(size / 2 + x * rad, size / 2 + y * rad, size * (0.018 + near * 0.03), 0, Math.PI * 2);
    ctx.fill();
  }
}

function paint(o) {
  const size = o.size;
  const turning = o.kind === "working" || o.kind === "tool";
  drawOrb(o.ctx, size, o.kind, turning ? angle + o.phase : 0.6, rgb(getComputedStyle(o.canvas).color));
}

function loop() {
  raf = 0;
  for (const o of orbs) if (!o.canvas.isConnected) orbs.delete(o);
  if (!orbs.size) return;
  if (still()) {
    for (const o of orbs) paint(o);
    return;
  }
  angle += 0.012;
  for (const o of orbs) paint(o);
  raf = requestAnimationFrame(loop);
}

function kick() {
  if (!raf) raf = requestAnimationFrame(loop);
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", kick);

export function attachOrb(canvas, kind = "working") {
  const css = canvas.clientWidth || 28;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(css * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const o = { canvas, ctx, kind, size: css, phase: (orbs.size * 0.9) % (Math.PI * 2) };
  orbs.add(o);
  paint(o);
  kick();
}

/** Map a session state to an orb kind. Pure. */
export function orbKind(state) {
  if (state === "working") return "working";
  if (state === "tool") return "tool";
  if (state === "permission" || state === "input" || state === "question") return "waiting";
  return "idle";
}
