// A slow random tune, mostly small steps so it does not sound like noise.
const WAITS = [2400, 3000, 3000, 4000];   // milliseconds between hits: change for pace
const BREATH = 3500;                      // extra pause between phrases
export function createMelody(count, play) {
  let timer = null, note = 0, left = 0;
  function next() {
    const n = count();
    const step = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
    let i = note + step;
    if (i < 0 || i >= n) i = note - step;
    note = Math.max(0, Math.min(n - 1, i));
    play(note);
    let wait = WAITS[Math.floor(Math.random() * WAITS.length)];
    if (--left <= 0) { left = 5 + Math.floor(Math.random() * 4); wait += BREATH; }   // breathe
    timer = setTimeout(next, wait);
  }
  return {
    start() { note = Math.floor(Math.random() * count()); left = 6; next(); },
    stop() { clearTimeout(timer); timer = null; },
    get playing() { return timer !== null; },
  };
}
