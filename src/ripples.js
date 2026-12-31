// A water surface: the 2D wave equation on a grid. Waves spread, pass through each other
// (adding up where crests meet, cancelling where crest meets trough) and bounce off bowls.
// Surface ripples only, not full fluid dynamics. This file knows nothing about the page.

const SPEED2 = 0.3;       // (cells per step) squared. Above 0.5 the sums would blow up.
const FADE = 0.985;       // how much of a wave is left after each step
const EDGE = 9;           // cells near the border soak waves up, so the screen is not a bathtub

// Higher tones make shorter waves and more points around the bowl
export const periodOf = hz => Math.max(11, Math.min(26, 26 - 6 * Math.log2(hz / 130)));   // steps
export const lobesOf = hz => Math.max(3, Math.min(8, Math.round(3 + 2 * Math.log2(hz / 130))));

export function createRipples(width, height) {
  const size = width * height;
  let now = new Float32Array(size), before = new Float32Array(size), steps = 0, bowls = [];
  const wall = new Uint8Array(size);
  const fade = new Float32Array(size);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const near = Math.max(0, 1 - Math.min(x, y, width - 1 - x, height - 1 - y) / EDGE);
      fade[i] = FADE - near * near * 0.12;
    }

  // call fn for every cell whose centre is within `reach` of (cx, cy)
  function around(cx, cy, reach, fn) {
    for (let y = Math.max(1, Math.ceil(cy - reach)); y <= Math.min(height - 2, cy + reach); y++)
      for (let x = Math.max(1, Math.ceil(cx - reach)); x <= Math.min(width - 2, cx + reach); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= reach) fn(y * width + x, d, x, y);
      }
  }

  return {
    get surface() { return now; },         // one height per cell
    // circles in cell units: { x, y, r }. Water cannot move inside them, so waves bounce off.
    setBowls(list) {
      wall.fill(0);
      bowls = list.map(b => {
        const rim = [];                   // the water touching the bowl, where its waves start
        around(b.x, b.y, b.r + 1.6, (i, d, x, y) => {
          if (d <= b.r) { wall[i] = 1; now[i] = before[i] = 0; }
          else rim.push({ i, angle: Math.atan2(y - b.y, x - b.x) });
        });
        return { rim, level: 0, hz: 200, angle: 0, phase: 0 };
      });
    },
    // how strongly bowl number i is sounding (0..1), its pitch, and where the mallet is
    sound(i, level, hz, angle) {
      if (bowls[i]) Object.assign(bowls[i], { level, hz, angle });
    },
    // one push at the rim: the front that runs out when a bowl is struck
    splash(i, amount) {
      bowls[i]?.rim.forEach(c => { if (!wall[c.i]) now[c.i] += amount; });
    },
    drop(cx, cy, amount, reach = 2.5) {
      around(cx, cy, reach, (i, d) => { if (!wall[i]) now[i] += amount * (0.5 + 0.5 * Math.cos(Math.PI * d / reach)); });
    },
    step() {
      steps++;
      for (const b of bowls) {
        if (b.level < 0.02) continue;
        b.phase += 2 * Math.PI / periodOf(b.hz);
        // long waves have gentle slopes, so low bowls push harder to be seen as well
        const push = Math.sin(b.phase) * b.level * 0.1 * periodOf(b.hz) / 13, lobes = lobesOf(b.hz);
        for (const c of b.rim)
          if (!wall[c.i]) now[c.i] += push * (0.55 + 0.45 * Math.cos(lobes * (c.angle - b.angle)));
      }
      const keep = 2 - 4 * SPEED2;
      for (let y = 1; y < height - 1; y++)
        for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
          if (wall[i]) continue;
          // the new height replaces the one from two steps ago, then the buffers swap
          before[i] = (keep * now[i] + SPEED2 * (now[i - 1] + now[i + 1] + now[i - width] + now[i + width]) - before[i]) * fade[i];
        }
      [now, before] = [before, now];
    },
    // the biggest wave left, to know when the water has come to rest
    motion() {
      let most = 0;
      for (let i = 0; i < size; i++) most = Math.max(most, Math.abs(now[i]), Math.abs(before[i]));
      return most;
    },
    sounding: () => bowls.some(b => b.level >= 0.02),
    clear() { now.fill(0); before.fill(0); },
  };
}
