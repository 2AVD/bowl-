// Which bowls exist and which are on the main screen. Saved in localStorage.
import { PRESETS } from "./presets.js";
import { STOCK_SETS } from "./sets.js";
import { METALS, noteName, pitchOf, tuned } from "./physics.js";

export const MAX_MAIN = 9;      // more would be too small to tap on a phone
export const MAX_CUSTOM = 12;
export const LIMITS = { diameter: [12, 28], thickness: [2.5, 6], unevenness: [0, 1] };
const HUES = { bronze: 32, copper: 16, brass: 46, "seven metals": 39, steel: 210 };
// Saved main screens from the earlier preview used note names as ids
const RENAMED = { g3: "mountain", a3: "river", c4: "hearth", d4: "meadow", e4: "wind", g4: "lark", a4: "star" };
const KEY = "singing-bowls-v2";

export const MAX_SETS = 8;
const entriesOf = ids => ids.map(id => ({ id, tune: false }));
const stockMain = () => entriesOf(STOCK_SETS[0].bowls);
let state = { custom: [], main: stockMain(), sets: [] };

// Saved data can be old or damaged, so keep only what makes sense
function clean(b) {
  const inRange = k => Number.isFinite(b?.[k]) && b[k] >= LIMITS[k][0] && b[k] <= LIMITS[k][1];
  if (!b || typeof b.id !== "string" || !METALS[b.metal] || !Object.keys(LIMITS).every(inRange)) return null;
  return { id: b.id, name: String(b.name || "My bowl").slice(0, 24), diameter: b.diameter,
    thickness: b.thickness, metal: b.metal, unevenness: b.unevenness };
}

function cleanSet(set) {
  if (typeof set?.id !== "string" || !Array.isArray(set.entries)) return null;
  const entries = set.entries.filter(e => find(e?.id)).map(e => ({ id: e.id, tune: !!e.tune })).slice(0, MAX_MAIN);
  return entries.length ? { id: set.id, name: String(set.name || "My set").slice(0, 28), entries } : null;
}

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (!saved) return;
    state.custom = saved.custom.map(clean).filter(Boolean).slice(0, MAX_CUSTOM);
    const main = saved.main.map(e => ({ ...e, id: RENAMED[e.id] || e.id })).filter(e => find(e.id)).slice(0, MAX_MAIN);
    if (main.length) state.main = main;
    state.sets = (saved.sets || []).map(cleanSet).filter(Boolean).slice(0, MAX_SETS);
  } catch { /* storage blocked or damaged: start with the stock bowls */ }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* still works until closed */ }
}

// Adds the values every screen needs: note name, colour, description
export function describe(b) {
  const note = noteName(pitchOf(b));
  return { hue: HUES[b.metal], description: "Your own bowl.", ...b, note };
}

export const isStock = id => PRESETS.some(b => b.id === id);
export const stock = () => PRESETS.map(describe);
export const custom = () => state.custom.map(describe);
export const find = id => [...stock(), ...custom()].find(b => b.id === id);
export const isOnMain = id => state.main.some(e => e.id === id);

const bowlsOf = entries => entries.map(e => {
  const b = find(e.id);
  return e.tune ? describe(tuned(b)) : b;
});
export const mainBowls = () => bowlsOf(state.main);

/* ---------- Sets ---------- */
export const sets = () => [
  ...STOCK_SETS.map(s => ({ ...s, stock: true, entries: entriesOf(s.bowls) })),
  ...state.sets.map(s => ({ ...s, stock: false, description: "Your own set." })),
].map(s => ({ ...s, bowls: bowlsOf(s.entries) }));

// Compared by content, so the title is never out of date after adding or removing a bowl
const signature = entries => entries.map(e => `${e.id}:${e.tune}`).sort().join();
export const activeSet = () => sets().find(s => signature(s.entries) === signature(state.main));

export function useSet(id) {
  const set = sets().find(s => s.id === id);
  if (!set) return;
  state.main = set.entries.map(e => ({ ...e }));
  save();
}

export function saveSet(name) {
  if (state.sets.length >= MAX_SETS) return false;
  state.sets.push({ id: `set-${Date.now().toString(36)}`, name: name.slice(0, 28), entries: state.main.map(e => ({ ...e })) });
  save();
  return true;
}

export function deleteSet(id) {
  state.sets = state.sets.filter(s => s.id !== id);
  save();
}

export function saveCustom(bowl) {
  const data = clean({ ...bowl, id: bowl.id || `my-${Date.now().toString(36)}` });
  const i = state.custom.findIndex(b => b.id === data.id);
  if (i >= 0) state.custom[i] = data;
  else if (state.custom.length < MAX_CUSTOM) state.custom.push(data);
  else return null;
  save();
  return data.id;
}

export function deleteCustom(id) {
  state.custom = state.custom.filter(b => b.id !== id);
  state.main = state.main.filter(e => e.id !== id);
  if (!state.main.length) state.main = stockMain();
  state.sets = state.sets.map(s => ({ ...s, entries: s.entries.filter(e => e.id !== id) })).filter(s => s.entries.length);
  save();
}

// replaceId empty = add as an extra bowl
export function putOnMain(id, { replaceId, tune }) {
  const entry = { id, tune };
  const i = state.main.findIndex(e => e.id === replaceId);
  if (i >= 0) state.main[i] = entry;
  else if (state.main.length < MAX_MAIN) state.main.push(entry);
  save();
}

export function removeFromMain(id) {
  if (state.main.length > 1) state.main = state.main.filter(e => e.id !== id);
  save();
}
