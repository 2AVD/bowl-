// Turns a bowl's shape and metal into its "modes": the separate tones it can ring with.
// This file knows nothing about audio or the page.

export const METALS = {
  // pitch: Hz constant in  pitch = constant * thickness(mm) / diameter(cm)^2
  //        (follows the speed of sound in the metal, relative to bronze)
  // ring:  how long it sounds compared with bronze
  // shine: how strong the high tones are compared with bronze
  // high:  below 1 = high tones die away even faster (soft metals)
  // These are tuned by ear and rough figures, not measurements of real bowls.
  bronze: { pitch: 23700, ring: 1.0,  shine: 1.0,  high: 1.0 },
  brass:  { pitch: 23300, ring: 0.75, shine: 1.15, high: 0.95 },
  copper: { pitch: 24500, ring: 0.55, shine: 0.55, high: 0.8 },
  "seven metals": { pitch: 24500, ring: 1.1, shine: 1.1, high: 1.0 },   // an invented blend
  steel:  { pitch: 35300, ring: 0.6,  shine: 1.3,  high: 1.0 },
};

// ratio: pitch compared with the lowest tone. order: ripples around the rim.
// ring: share of the lowest tone's ring time, so high tones fade first.
const SHAPE = [
  { ratio: 1.0, order: 2, level: 1.00, ring: 1.00, split: 1.0 },
  { ratio: 2.8, order: 3, level: 0.42, ring: 0.45, split: 1.7 },
  { ratio: 5.4, order: 4, level: 0.16, ring: 0.20, split: 2.6 },
  { ratio: 8.6, order: 5, level: 0.05, ring: 0.09, split: 3.5 },
];

export const pitchOf = b => METALS[b.metal].pitch * b.thickness / (b.diameter * b.diameter);

export function modesFor(bowl) {
  const metal = METALS[bowl.metal];
  const base = pitchOf(bowl);
  // Seconds to fade by 60 dB (to practically silent). Lower bowls ring longer.
  const ring = 24 * metal.ring * Math.pow(196 / base, 0.35);
  return SHAPE.map((s, i) => {
    // Hammering leaves each bowl with slightly different overtones. The same bowl always
    // gets the same ones. The lowest tone is left alone, so the note stays exact.
    const dent = Math.sin(bowl.diameter * 12.9898 + i * 78.233);
    const freq = base * s.ratio * (1 + (i ? 0.04 * bowl.unevenness * dent : 0));
    // A real bowl is never perfectly round, so each tone is two tones very close together.
    // The shimmer is partly in proportion to pitch: calmer on big bowls, quicker on small ones.
    const beat = (0.15 + 1.6 * bowl.unevenness) * s.split * (0.5 + base / 600);
    return {
      order: s.order,
      pair: [freq - beat / 2, freq + beat / 2],
      level: s.level * (i ? metal.shine : 1),
      ring: ring * s.ring * Math.pow(metal.high, i),
    };
  }).filter(m => m.pair[1] < 9000);   // very high tones only add harshness
}

/* ---------- Notes and tuning ---------- */
const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const SCALE = [0, 2, 4, 7, 9];                       // C D E G A, the stock bowls' scale
const toMidi = hz => 69 + 12 * Math.log2(hz / 440);
const toHz = midi => 440 * Math.pow(2, (midi - 69) / 12);

export function noteName(hz) {
  const m = Math.round(toMidi(hz));
  return NAMES[m % 12] + (Math.floor(m / 12) - 1);
}

// How far a bowl is from the nearest note of the scale, in cents (100 = a semitone)
export function centsOff(bowl) {
  const exact = toMidi(pitchOf(bowl));
  let best = Infinity;
  for (let m = Math.floor(exact) - 6; m <= exact + 6; m++)
    if (SCALE.includes(m % 12) && Math.abs(m - exact) < Math.abs(best - exact)) best = m;
  return (exact - best) * 100;
}

// Tune like a bowl maker: keep the size (and look), adjust the thickness
export function tuned(bowl) {
  const target = toHz(toMidi(pitchOf(bowl)) - centsOff(bowl) / 100);
  return { ...bowl, thickness: bowl.thickness * target / pitchOf(bowl) };
}
