// Screens, buttons and dialogs.
import * as store from "./store.js";
import { METALS, pitchOf, centsOff, noteName, tuned } from "./physics.js";
import { drawBowl, prepareCanvas, sizeOf } from "./draw.js";
import { createStage } from "./stage.js";
import { createMelody } from "./melody.js";
import { getEngine, setVolume } from "./audio.js";

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const button = (text, onclick, props = {}) => el("button", { type: "button", textContent: text, onclick, ...props });

export function startUI() {
  const stages = {
    main: createStage($("#main canvas"), getEngine, { keys: matchMedia("(pointer: fine)").matches }),
    collection: createStage($("#detail-canvas"), getEngine),
    create: createStage($("#create canvas"), getEngine),
  };
  let screen = "main", selected = null, draft = null;

  // Melody walks from low to high pitch, whatever order the bowls are placed in
  const byPitch = () => store.mainBowls().map((b, i) => [pitchOf(b), i]).sort((a, b) => a[0] - b[0]);
  const melody = createMelody(() => stages.main.count, i => stages.main.strike(byPitch()[i][1]));

  function setMelody(on) {
    melody.stop();
    if (on) { getEngine(); melody.start(); }
    $("#melody").textContent = on ? "Stop melody" : "Melody";
    $("#melody").setAttribute("aria-pressed", on);
  }

  function show(name) {
    stages[screen].release();
    setMelody(false);
    screen = name;
    for (const id of ["main", "collection", "create"]) $(`#${id}`).hidden = id !== name;
    if (name === "main") stages.main.setBowls(store.mainBowls());
    if (name === "collection") renderCollection();
  }

  /* ---------- Collection ---------- */
  function renderCollection() {
    selected = store.find(selected)?.id ?? store.mainBowls()[0].id;
    const tile = bowl => {
      const canvas = el("canvas", { className: "thumb" });
      const node = button("", () => { selected = bowl.id; renderCollection(); }, { className: "tile" });
      node.setAttribute("aria-pressed", bowl.id === selected);
      node.append(canvas, el("span", { textContent: bowl.name }), el("small", { textContent: store.isOnMain(bowl.id) ? "on main" : "" }));
      requestAnimationFrame(() => {
        const { ctx, width, height } = prepareCanvas(canvas);
        drawBowl(ctx, bowl, { x: width / 2, y: height / 2, r: width * 0.33 * sizeOf(bowl) }, { label: false });
      });
      return node;
    };
    $("#stock-list").replaceChildren(...store.stock().map(tile));
    const own = store.custom();
    $("#custom-list").replaceChildren(...(own.length ? own.map(tile) : [el("p", { textContent: "None yet. Create your first bowl." })]));
    renderDetail(store.find(selected));
    $(".tile[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
  }

  function renderDetail(bowl) {
    stages.collection.setBowls([bowl]);
    const off = centsOff(bowl);
    const rows = [
      ["Note", bowl.note + (Math.abs(off) > 3 ? " (not quite in tune)" : "")],
      ["Pitch", `${pitchOf(bowl).toFixed(1)} Hz`],
      ["Diameter", `${bowl.diameter.toFixed(1)} cm`],
      ["Wall", `${bowl.thickness.toFixed(1)} mm`],
      ["Metal", bowl.metal],
      ["Shimmer", `${Math.round(bowl.unevenness * 100)}%`],
    ];
    const onMain = store.isOnMain(bowl.id);
    const actions = [onMain
      ? button("Remove from main", () => { store.removeFromMain(bowl.id); renderCollection(); },
          { disabled: store.mainBowls().length === 1 })
      : button("Add to main", () => addToMain(bowl), { className: "primary" })];
    if (store.isStock(bowl.id)) {
      actions.push(button("Copy and change", () => edit({ ...bowl, id: "", name: `My ${bowl.name}` })));
    } else {
      actions.push(button("Edit", () => edit(bowl)), button("Delete", async () => {
        if (await ask(`Delete “${bowl.name}”?`, [["Delete", true]])) { store.deleteCustom(bowl.id); renderCollection(); }
      }));
    }
    $("#specs").replaceChildren(
      el("h2", { textContent: bowl.name }),
      el("p", { textContent: bowl.description }),
      el("dl", {}, ...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])),
      el("div", { className: "row" }, ...actions));
  }

  /* ---------- Adding to the main screen ---------- */
  // Shows choices; resolves with the chosen value, or undefined on cancel
  function ask(title, choices) {
    const dialog = $("#dialog");
    return new Promise(resolve => {
      let answer;
      const pick = value => { answer = value; dialog.close(); };
      dialog.replaceChildren(el("h2", { textContent: title }),
        el("div", { className: "choices" }, ...choices.map(([text, v]) => button(text, () => pick(v))),
          button("Cancel", () => pick(undefined))));
      dialog.onclose = () => resolve(answer);
      dialog.showModal();
    });
  }

  async function addToMain(bowl) {
    const current = store.mainBowls();
    const full = current.length >= store.MAX_MAIN;
    const choices = current.map(b => [`Replace ${b.name}`, b.id]);
    if (!full) choices.unshift(["Add as a new bowl", ""]);
    const replaceId = await ask(full ? "Main screen is full. Which one should it replace?" : "Add or replace?", choices);
    if (replaceId === undefined) return;

    let tune = false;
    if (Math.abs(centsOff(bowl)) > 3) {
      const target = noteName(pitchOf(tuned(bowl)));
      tune = await ask("Tune it to the others?", [[`Yes, tune to ${target}`, true], ["No, keep its own pitch", false]]);
      if (tune === undefined) return;
    }
    store.putOnMain(bowl.id, { replaceId, tune });
    show("main");
  }

  /* ---------- Create and edit ---------- */
  function edit(bowl) {
    if (!bowl.id && store.custom().length >= store.MAX_CUSTOM) {
      ask(`You have ${store.MAX_CUSTOM} bowls already. Delete one first.`, []);
      return;
    }
    const { id = "", name, diameter, thickness, metal, unevenness } = bowl;
    draft = { id, name, diameter, thickness, metal, unevenness };
    for (const key of Object.keys(draft)) if (key !== "id") $(`#form [name=${key}]`).value = draft[key];
    show("create");
    updateDraft();
  }

  function updateDraft() {
    const form = $("#form");
    draft = { ...draft, name: form.elements.name.value, metal: form.elements.metal.value,
      diameter: +form.elements.diameter.value, thickness: +form.elements.thickness.value,
      unevenness: +form.elements.unevenness.value };
    const preview = store.describe({ ...draft, id: draft.id || "draft" });
    stages.create.setBowls([preview]);
    const hz = pitchOf(preview);
    $("#readout").textContent = `${preview.note} · ${hz.toFixed(0)} Hz` +
      (hz < 150 ? " · very low, quiet on phone speakers" : "");
  }

  $("#form [name=metal]").replaceChildren(...Object.keys(METALS).map(m => el("option", { value: m, textContent: m })));
  $("#form").addEventListener("input", updateDraft);
  $("#form").addEventListener("change", e => { if (e.target.name !== "name") stages.create.strike(0); });
  $("#form").addEventListener("submit", e => {
    e.preventDefault();
    const id = store.saveCustom({ ...draft, name: draft.name.trim() || "My bowl" });
    if (id) selected = id;
    show("collection");
  });

  /* ---------- Buttons and keys ---------- */
  $("#melody").onclick = () => setMelody(!melody.playing);
  $("#open-collection").onclick = () => show("collection");
  const fresh = () => edit({ name: "My bowl", diameter: 19, thickness: 4.2, metal: "bronze", unevenness: 0.35 });
  $("#add-bowl").onclick = fresh;
  $("#new-bowl").onclick = fresh;
  $("#restore").onclick = async () => {
    if (!await ask("Put the original 7 bowls back on the main screen?", [["Restore", true]])) return;
    store.restoreStock();
    show("main");
  };
  document.querySelectorAll("[data-back]").forEach(b => (b.onclick = () => show("main")));
  $("#volume").oninput = e => setVolume(+e.target.value);

  addEventListener("keydown", e => {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (screen === "main" && !$("#dialog").open && m && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)
      stages.main.strike(m[1] - 1);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { setMelody(false); stages[screen].release(); }
  });

  show("main");
}
