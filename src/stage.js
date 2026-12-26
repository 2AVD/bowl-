// A canvas with playable bowls: layout, touch and animation.
// Used by the main screen, the collection and the create screen.
import { drawBowl, drawRipple, drawWaterline, prepareCanvas, sizeOf } from "./draw.js";

export function createStage(canvas, getEngine, { keys = false, floating = false, inset = () => [0, 0] } = {}) {
  let items = [];                       // { bowl, x, y, r, energy, glow, mallet }
  const pointers = new Map();
  let ripples = [], rippleClock = 0;
  const ripple = (it, strength) => ripples.push({ it, age: 0, strength });
  let engine = null, last = performance.now();
  const audio = () => (engine = getEngine());

  function layout(width, fullHeight) {
    // the canvas may run under the header and buttons, so ripples can cross the whole screen
    const [top, bottom] = inset();
    const height = fullHeight - top - bottom;
    const n = items.length;
    let best = { r: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const r = Math.min(width / cols, height / rows) * 0.42;
      if (r > best.r) best = { r, cols, rows };
    }
    const r = Math.min(best.r, 130);
    const cellW = Math.min(width / best.cols, r / 0.38);
    const cellH = Math.min(height / best.rows, r / 0.38);
    // sizes are relative to the biggest bowl shown, so big ones never overlap
    const biggest = n > 1 ? Math.max(...items.map(it => sizeOf(it.bowl))) : 1.25;
    items.forEach((it, i) => {
      const row = Math.floor(i / best.cols);
      const inRow = Math.min(best.cols, n - row * best.cols);
      it.x = width / 2 + (i % best.cols - (inRow - 1) / 2) * cellW;
      it.y = top + height / 2 + (row - (best.rows - 1) / 2) * cellH;
      it.r = r * sizeOf(it.bowl) / biggest;
    });
  }

  function strikeItem(it, angle) {
    it.auto = 0;
    audio().strike(it.bowl, { angle });
    it.glow = 1;
    ripple(it, 1);
  }

  function stopRubbing(it) {
    if (it.energy) engine?.rub(it.bowl, 0, { touching: false });
    it.energy = 0;
    it.auto = 0;
  }

  const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  canvas.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    audio();
    const [x, y] = local(e);
    const gap = it => Math.hypot(x - it.x, y - it.y) / it.r;
    const it = items.reduce((a, b) => (!a || gap(b) < gap(a) ? b : a), null);
    if (!it || gap(it) > 1.3) return;
    canvas.setPointerCapture(e.pointerId);
    const angle = Math.atan2(y - it.y, x - it.x);
    it.auto = 0;                          // your finger takes over from the melody
    const onRim = gap(it) > 0.5;
    if (!onRim) strikeItem(it, angle);
    pointers.set(e.pointerId, { it, onRim, last: angle, turned: 0, time: performance.now() });
  });

  canvas.addEventListener("pointermove", e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const [x, y] = local(e);
    const a = Math.atan2(y - p.it.y, x - p.it.x);
    const step = Math.abs(Math.atan2(Math.sin(a - p.last), Math.cos(a - p.last)));
    p.last = a;
    if (Math.hypot(x - p.it.x, y - p.it.y) < p.it.r * 0.15) return;
    p.turned += step;
    p.it.mallet = a;
    if (p.turned > 0.35) p.it.energy = Math.min(0.9, p.it.energy + Math.min(step, 0.5) * 0.11);
  });

  function release(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    audio();                              // some phones only unlock sound on release
    p.it.mallet = null;
    if (e.type === "pointerup" && p.onRim && p.turned < 0.2 && performance.now() - p.time < 600)
      strikeItem(p.it, p.last);
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("contextmenu", e => e.preventDefault());

  function frame(now) {
    requestAnimationFrame(frame);
    if (!pointers.size && now - last < 30) return;    // half speed when untouched saves power
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!canvas.offsetParent) return;     // this screen is not showing
    const { ctx, width, height } = prepareCanvas(canvas);
    layout(width, height);
    rippleClock += dt;
    const emit = rippleClock > 0.7;       // a rubbed bowl keeps sending out rings
    if (emit) rippleClock = 0;
    ripples = ripples.filter(p => (p.age += dt / 3) < 1 && items.includes(p.it));
    ripples.forEach(p => drawRipple(ctx, p.it.bowl, p.it, p.age, p.strength));
    items.forEach((it, i) => {
      if (emit && it.energy > 0.06) ripple(it, it.energy);
      it.glow *= Math.exp(-dt / 2.5);
      const circling = it.auto > 0;
      if (circling) {                     // the melody circles the rim by itself
        it.auto -= dt;
        it.energy += (0.8 - it.energy) * Math.min(1, dt / 1.5);
        it.mallet = it.auto > 0 ? (it.mallet ?? -Math.PI / 2) + dt * 2.6 : null;
      }
      if (it.energy > 0) {
        if (!circling) it.energy *= Math.exp(-dt / 2.2);
        if (it.energy < 0.002 && !circling) stopRubbing(it);
        else engine?.rub(it.bowl, it.energy, { touching: circling || [...pointers.values()].some(p => p.it === it) });
      }
      // floating bowls drift a little; touch still uses the resting place
      const at = floating ? { x: it.x + Math.sin(now / 2300 + i * 2) * 2, y: it.y + Math.sin(now / 1700 + i) * 3, r: it.r } : it;
      if (floating) drawWaterline(ctx, at);
      drawBowl(ctx, it.bowl, at, { light: Math.min(1, it.glow + it.energy), time: now / 1000,
        mallet: it.mallet, key: keys ? String(i + 1) : "" });
    });
  }
  requestAnimationFrame(frame);

  return {
    // keeps the glow and rubbing of bowls that stay
    setBowls(bowls) {
      pointers.clear();
      const old = new Map(items.map(it => [it.bowl.id, it]));
      items = bowls.map(bowl => ({ x: 0, y: 0, r: 0, energy: 0, glow: 0, auto: 0, ...old.get(bowl.id), bowl, mallet: null }));
      old.forEach((it, id) => { if (!bowls.some(b => b.id === id)) stopRubbing(it); });
    },
    sing(index, seconds) { if (items[index]) { audio(); items[index].auto = seconds; } },
    strike(index) { if (items[index]) strikeItem(items[index], -0.8); },
    release() { pointers.clear(); items.forEach(it => { it.mallet = null; stopRubbing(it); }); },
    get count() { return items.length; },
  };
}
