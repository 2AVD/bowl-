// A canvas with playable bowls: layout, touch and animation.
// Used by the main screen, the collection and the create screen.
import { drawBowl, drawRipple, drawWaterline, prepareCanvas, sizeOf } from "./draw.js";
import { pitchOf } from "./physics.js";
import { lobesOf } from "./ripples.js";

export function createStage(canvas, getEngine, { keys = false, floating = false, inset = () => [0, 0], water = null } = {}) {
  let items = [];                       // { bowl, x, y, r, energy, glow, mallet }
  const pointers = new Map();
  let ripples = [], rippleClock = 0;
  const ripple = (it, strength) => ripples.push({ it, age: 0, strength });
  const trails = new Map();              // fingers drawing on open water
  const wet = () => water?.moving;       // real ripples replace the drawn rings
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
      const r = Math.min(width / cols, height / (rows + 0.2)) * 0.43;
      if (r > best.r) best = { r, cols, rows };
    }
    const r = Math.min(best.r, 145);
    const cellW = Math.min(width / best.cols, r / 0.38);
    const cellH = Math.min(height / (best.rows + (n > 1 ? 0.2 : 0)), r / 0.38);
    // sizes are relative to the biggest bowl shown, so big ones never overlap
    const biggest = n > 1 ? Math.max(...items.map(it => sizeOf(it.bowl))) : 1.25;
    items.forEach((it, i) => {
      const row = Math.floor(i / best.cols);
      const inRow = Math.min(best.cols, n - row * best.cols);
      it.x = width / 2 + (i % best.cols - (inRow - 1) / 2) * cellW;
      // neighbours sit a little higher and lower, like bowls set down by hand
      const stagger = n > 1 ? (i % best.cols % 2 ? 0.09 : -0.09) * cellH : 0;
      it.y = top + height / 2 + (row - (best.rows - 1) / 2) * cellH + stagger;
      it.r = r * sizeOf(it.bowl) / biggest;
    });
  }

  function strikeItem(it, angle) {
    it.auto = null;
    audio().strike(it.bowl, { angle });
    it.glow = 1;
    disturb(it);
  }

  function disturb(it) {
    if (wet()) water.splash(items.indexOf(it), 0.5);
    else ripple(it, 1);
  }

  // stage pixels to screen pixels, which is what the water uses
  const onScreen = (x, y) => { const r = canvas.getBoundingClientRect(); return [x + r.left, y + r.top]; };

  function stopRubbing(it) {
    if (it.energy) engine?.rub(it.bowl, 0, { touching: false });
    it.energy = 0;
  }

  const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  canvas.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    audio();
    const [x, y] = local(e);
    const gap = it => Math.hypot(x - it.x, y - it.y) / it.r;
    const it = items.reduce((a, b) => (!a || gap(b) < gap(a) ? b : a), null);
    if (!it || gap(it) > 1.3) {
      if (!wet()) return;
      canvas.setPointerCapture(e.pointerId);
      trails.set(e.pointerId, [e.clientX, e.clientY]);
      water.drop(e.clientX, e.clientY, 1.4);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const angle = Math.atan2(y - it.y, x - it.x);
    it.auto = null;                       // your finger takes over the picture
    const onRim = gap(it) > 0.5;
    if (!onRim) strikeItem(it, angle);
    pointers.set(e.pointerId, { it, onRim, last: angle, turned: 0, swept: 0, speed: 0, still: 0, time: performance.now() });
  });

  canvas.addEventListener("pointermove", e => {
    const trail = trails.get(e.pointerId);
    if (trail && Math.hypot(e.clientX - trail[0], e.clientY - trail[1]) > 14) {
      trails.set(e.pointerId, [e.clientX, e.clientY]);
      water.drop(e.clientX, e.clientY, 0.55);
    }
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const [x, y] = local(e);
    const a = Math.atan2(y - p.it.y, x - p.it.x);
    const step = Math.abs(Math.atan2(Math.sin(a - p.last), Math.cos(a - p.last)));
    p.last = a;
    if (Math.hypot(x - p.it.x, y - p.it.y) < p.it.r * 0.15) return;
    p.turned += step;
    p.swept += Math.min(step, 1.5);       // collected here, turned into a speed once per frame
    p.it.mallet = a;
  });

  function release(e) {
    trails.delete(e.pointerId);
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

  // How fast the finger circles decides how strongly the bowl sings. Speeds are in radians
  // per second: 6 is about one turn a second.
  function rubbing(p, dt) {
    p.speed += (p.swept / dt - p.speed) * Math.min(1, dt / 0.15);
    p.swept = 0;
    if (p.turned <= 0.35) return;         // not circling yet: this may still be a tap
    const it = p.it;
    if (p.speed < 0.8) {                  // resting on the rim
      p.still += dt;
      if (p.still > 0.3 && !p.damped) {
        audio().damp(it.bowl);
        it.energy = it.glow = 0;
        it.auto = null;
        p.damped = true;
      }
      return;
    }
    p.still = 0;
    p.damped = false;
    const target = 0.9 * Math.pow(Math.min(1, p.speed / 9), 0.9);
    it.energy += (target - it.energy) * Math.min(1, dt / (target > it.energy ? 0.7 : 0.35));
    audio().rub(it.bowl, it.energy);      // audio() also wakes sleeping sound
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!pointers.size && now - last < 30) return;    // half speed when untouched saves power
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!canvas.offsetParent) {           // this screen is not showing: don't pile up rings
      ripples = [];
      items.forEach(it => (it.glow = 0));
      water?.setBowls([]);
      return;
    }
    const { ctx, width, height } = prepareCanvas(canvas);
    layout(width, height);
    rippleClock += dt;
    const emit = rippleClock > 0.7;       // a rubbed bowl keeps sending out rings
    if (emit) rippleClock = 0;
    ripples = ripples.filter(p => (p.age += dt / 3) < 1 && items.includes(p.it));
    ripples.forEach(p => drawRipple(ctx, p.it.bowl, p.it, p.age, p.strength));
    pointers.forEach(p => rubbing(p, dt));
    const sounds = [];
    const held = new Set([...pointers.values()].filter(p => p.turned > 0.35).map(p => p.it));
    items.forEach((it, i) => {
      it.glow *= Math.exp(-dt / 2.5);
      if (it.energy > 0 && !held.has(it)) {       // mallet lifted: it rings on and slowly fades
        it.energy *= Math.exp(-dt / 2.2);
        if (it.energy < 0.002) stopRubbing(it);
        else engine?.rub(it.bowl, it.energy, { touching: false });
      }
      // the melody's circling: picture only, the sound is already scheduled
      let glow = 0, mallet = it.mallet;
      if (it.auto) {
        const t = (now - it.auto.start) / 1000, over = t - it.auto.seconds;
        glow = 0.8 * Math.min(1, t / 1.5) * (over > 0 ? Math.exp(-over / 2.2) : 1);
        if (over < 0) mallet = -Math.PI / 2 + t * 2.6;
        if (over > 8) it.auto = null;
      }
      // floating bowls drift a little; touch still uses the resting place
      const at = floating ? { x: it.x + Math.sin(now / 2300 + i * 2) * 2, y: it.y + Math.sin(now / 1700 + i) * 3, r: it.r } : it;
      if (floating) drawWaterline(ctx, at);
      const loud = Math.max(it.energy, it.glow, glow), hz = pitchOf(it.bowl);
      if (water) {
        const [x, y] = onScreen(it.x, it.y);
        sounds.push({ x, y, r: it.r, level: loud, hz, angle: mallet ?? -Math.PI / 2 });
        // rubbed hard, water jumps off the rim and lands outside
        if (wet() && it.energy > 0.45 && Math.random() < (it.energy - 0.45) * dt * 14) {
          const a = Math.random() * Math.PI * 2, far = it.r * (1.25 + Math.random() * 0.5);
          water.drop(x + Math.cos(a) * far, y + Math.sin(a) * far, 0.45);
        }
      }
      if (!wet() && emit && Math.max(it.energy, glow) > 0.06) ripple(it, Math.max(it.energy, glow));
      drawBowl(ctx, it.bowl, at, { light: Math.min(1, it.glow + it.energy + glow), time: now / 1000,
        lobes: lobesOf(hz), shake: Math.max(it.energy, it.glow * 0.7, glow * 0.8),
        mallet, name: floating, key: keys ? String(i + 1) : "" });
    });
    water?.setBowls(sounds);
  }
  requestAnimationFrame(frame);

  return {
    // keeps the glow and rubbing of bowls that stay
    setBowls(bowls) {
      pointers.clear();
      trails.clear();
      const old = new Map(items.map(it => [it.bowl.id, it]));
      items = bowls.map(bowl => ({ x: 0, y: 0, r: 0, energy: 0, glow: 0, auto: null, ...old.get(bowl.id), bowl, mallet: null }));
      old.forEach((it, id) => { if (!bowls.some(b => b.id === id)) stopRubbing(it); });
    },
    strike(index) { if (items[index]) strikeItem(items[index], -0.8); },
    // show a hit or a circle that was started elsewhere
    animate(id, seconds) {
      const it = items.find(it => it.bowl.id === id);
      if (!it || document.hidden) return;
      if (seconds) it.auto = { start: performance.now(), seconds };
      else { it.auto = null; it.glow = 1; disturb(it); }
    },
    stopAnimation() { items.forEach(it => (it.auto = null)); },
    release() { pointers.clear(); items.forEach(it => { it.mallet = null; stopRubbing(it); }); },
    get count() { return items.length; },
  };
}
