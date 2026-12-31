// Screens, buttons and dialogs.
import * as store from "./store.js";
import { METALS, pitchOf, centsOff, noteName, tuned } from "./physics.js";
import { drawBowl, prepareCanvas, sizeOf } from "./draw.js";
import { createStage } from "./stage.js";
import { createMelody } from "./melody.js";
import { getEngine, setVolume, restartAudio, tapSound } from "./audio.js";
import { canRecord, startRecording, MAX_MINUTES } from "./recorder.js";
import { settings, saveSettings } from "./settings.js";

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const button = (text, onclick, props = {}) => el("button", { type: "button", textContent: text, onclick, ...props });

export function startUI(water) {
  const stages = {
    main: createStage($("#main canvas"), getEngine, { keys: matchMedia("(pointer: fine)").matches, floating: true, water,
      inset: () => [$("#main header").offsetHeight, $("#main footer").offsetHeight] }),
    collection: createStage($("#detail-canvas"), getEngine),
    create: createStage($("#create canvas"), getEngine),
  };
  let screen = "main", selected = null, draft = null, tab = "sets";

  // The melody keeps playing on every screen and in background tabs, so it talks to the
  // sound engine directly. It walks from low to high pitch, wherever the bowls are placed.
  const byPitch = () => store.mainBowls().sort((a, b) => pitchOf(a) - pitchOf(b));
  let clock = null, wakeLock = null, singing = null;
  const melody = createMelody(() => store.mainBowls().length, (i, hold) => {
    const bowls = byPitch();
    const bowl = bowls[Math.min(i, bowls.length - 1)];
    if (hold) { getEngine().sing(bowl, hold); singing = bowl; }
    else getEngine().strike(bowl);
    stages.main.animate(bowl.id, hold);
  }, () => settings.pause, () => settings.style, () => setMelody(false));

  // Keep the screen on while a melody plays, otherwise the phone locks and it stops
  async function keepAwake(on) {
    try {
      if (on) wakeLock = await navigator.wakeLock?.request("screen");
      else { await wakeLock?.release(); wakeLock = null; }
    } catch { /* not available or refused: the melody still plays */ }
  }

  function melodyLabel() {
    const s = melody.secondsLeft();
    $("#melody span").textContent = !melody.playing ? "Melody" :
      s === null ? "Stop" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function setMelody(on) {
    if (!on && singing) { getEngine().release(singing); stages.main.stopAnimation(); singing = null; }
    melody.stop();
    clearInterval(clock);
    if (on) { getEngine(); melody.start(settings.minutes); clock = setInterval(melodyLabel, 500); }
    keepAwake(on || !!take);
    melodyLabel();
    $("#melody").setAttribute("aria-pressed", on);
  }

  function show(name) {
    stages[screen]?.release();
    screen = name;
    for (const id of ["main", "collection", "create", "about"]) $(`#${id}`).hidden = id !== name;
    if (name === "main") renderMain();
    if (name === "collection") renderCollection();
  }

  function renderMain() {
    const set = store.activeSet();
    $("#set-name span").textContent = set?.name ?? "My mix";
    $("#set-story").textContent = set?.description ?? "Your own choice of bowls.";
    $("#volume-panel").hidden = true;
    $("#open-volume").setAttribute("aria-expanded", false);
    stages.main.setBowls(store.mainBowls());
  }

  /* ---------- Collection ---------- */
  function renderCollection() {
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === tab));
    $("#tab-sets").hidden = tab !== "sets";
    $("#tab-bowls").hidden = tab !== "bowls";
    if (tab === "sets") { stages.collection.setBowls([]); renderSets(); }
    else renderBowls();
  }

  function renderSets() {
    const current = store.activeSet()?.id;
    $("#set-list").replaceChildren(...store.sets().map(set => {
      const canvas = el("canvas", { ariaHidden: "true" });
      const inUse = set.id === current;
      const actions = [button(inUse ? "On main screen" : "Use this set", () => { store.useSet(set.id); show("main"); },
        { className: inUse ? "" : "primary" })];
      if (!set.stock) actions.push(button("Delete", async () => {
        if (await ask(`Delete the set “${set.name}”? Its bowls stay.`, [["Delete set", true]])) { store.deleteSet(set.id); renderSets(); }
      }));
      const card = el("article", { className: `set glass${inUse ? " current" : ""}` },
        el("h3", { textContent: set.name }), el("p", { textContent: set.description }), canvas,
        el("div", { className: "row" }, ...actions));
      requestAnimationFrame(() => drawCluster(canvas, set.bowls));
      return card;
    }));
    $("#save-set").disabled = !!current;       // already saved under a name
  }

  // the bowls of a set in a row, big to small as they really are
  function drawCluster(canvas, bowls) {
    const { ctx, width, height } = prepareCanvas(canvas);
    const step = Math.min(height, width / bowls.length);
    bowls.forEach((bowl, i) => drawBowl(ctx, bowl,
      { x: step * (i + 0.5), y: height / 2, r: step * 0.38 * sizeOf(bowl) }, { label: false }));
  }

  // Asks for a short text; resolves with it, or "" on cancel
  function askName(title, value) {
    const dialog = $("#dialog");
    return new Promise(resolve => {
      const input = el("input", { type: "text", value, maxLength: 28, required: true, ariaLabel: title });
      const form = el("form", { method: "dialog", className: "choices" }, input,
        el("button", { className: "primary", value: "save", textContent: "Save set" }),
        button("Cancel", () => dialog.close()));
      dialog.returnValue = "";
      dialog.replaceChildren(el("h2", { textContent: title }), form);
      dialog.onclose = () => resolve(dialog.returnValue === "save" ? input.value.trim() : "");
      dialog.showModal();
      input.select();
    });
  }

  async function saveCurrentSet() {
    if (store.sets().filter(s => !s.stock).length >= store.MAX_SETS) {
      ask(`You have ${store.MAX_SETS} sets already. Delete one first.`, []);
      return;
    }
    const name = await askName("Name your set", "My set");
    if (name && store.saveSet(name)) renderSets();
  }

  function renderBowls() {
    selected = store.find(selected)?.id ?? store.mainBowls()[0].id;
    const tile = bowl => {
      const canvas = el("canvas", { className: "thumb" });
      const node = button("", () => { selected = bowl.id; renderBowls(); }, { className: "tile" });
      node.setAttribute("aria-pressed", bowl.id === selected);
      node.append(canvas, el("span", { textContent: bowl.name }), el("small", { textContent: store.isOnMain(bowl.id) ? "On main" : "" }));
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
      ["Note", bowl.note + (Math.abs(off) > 3 ? ", off key" : "")],
      ["Pitch", `${pitchOf(bowl).toFixed(1)} Hz`],
      ["Diameter", `${bowl.diameter.toFixed(1)} cm`],
      ["Wall", `${bowl.thickness.toFixed(1)} mm`],
      ["Metal", bowl.metal],
      ["Shimmer", `${Math.round(bowl.unevenness * 100)}%`],
    ];
    const onMain = store.isOnMain(bowl.id);
    const actions = [onMain
      ? button("Remove from main", () => { store.removeFromMain(bowl.id); renderBowls(); },
          { disabled: store.mainBowls().length === 1 })
      : button("Add to main", () => addToMain(bowl), { className: "primary" })];
    if (store.isStock(bowl.id)) {
      actions.push(button("Copy and change", () => edit({ ...bowl, id: "", name: `My ${bowl.name}` })));
    } else {
      actions.push(button("Edit", () => edit(bowl)), button("Delete", async () => {
        if (await ask(`Delete “${bowl.name}”?`, [["Delete", true]])) { store.deleteCustom(bowl.id); renderBowls(); }
      }));
    }
    $("#specs").replaceChildren(
      el("h3", { textContent: bowl.name }),
      el("p", { textContent: bowl.description }),
      el("dl", {}, ...rows.map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v })))),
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
    for (const key of Object.keys(draft)) if (key !== "id") $("#form").elements[key].value = draft[key];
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
    $("#readout strong").textContent = preview.note;
    $("#readout span").textContent = `${hz.toFixed(0)} Hz` + (hz < 150 ? ", very low and quiet on phone speakers" : "");
  }

  $("#metals").append(...Object.keys(METALS).map(m =>
    el("label", {}, el("input", { type: "radio", name: "metal", value: m }), m[0].toUpperCase() + m.slice(1))));
  $("#form").addEventListener("input", updateDraft);
  $("#form").addEventListener("change", e => { if (e.target.name !== "name") stages.create.strike(0); });
  $("#form").addEventListener("submit", e => {
    e.preventDefault();
    const id = store.saveCustom({ ...draft, name: draft.name.trim() || "My bowl" });
    if (id) selected = id;
    tab = "bowls";
    show("collection");
  });

  /* ---------- Buttons and keys ---------- */
  document.querySelectorAll("[data-about]").forEach(a => (a.onclick = e => {
    e.preventDefault();
    $("#settings").close();
    const frame = $("#about iframe");
    frame.src = "about.html";
    show("about");
  }));
  $("#melody").onclick = () => setMelody(!melody.playing);
  $("#open-collection").onclick = () => show("collection");
  $("#set-name").onclick = () => { tab = "sets"; show("collection"); };
  document.querySelectorAll("[data-tab]").forEach(b => (b.onclick = () => { tab = b.dataset.tab; renderCollection(); }));
  $("#save-set").onclick = saveCurrentSet;
  const fresh = () => edit({ name: "My bowl", diameter: 19, thickness: 4.2, metal: "bronze", unevenness: 0.35 });
  $("#add-bowl").onclick = fresh;
  $("#new-bowl").onclick = fresh;
  $("#open-volume").onclick = () => {
    const panel = $("#volume-panel");
    panel.hidden = !panel.hidden;
    $("#open-volume").setAttribute("aria-expanded", !panel.hidden);
  };
  // the how-to line has done its job once someone plays
  $("#main canvas").addEventListener("pointerdown", () => {
    $("#hint").classList.add("seen");
    $("#volume-panel").hidden = true;
    $("#open-volume").setAttribute("aria-expanded", false);
  });
  document.querySelectorAll("[data-back]").forEach(b => (b.onclick = () => show("main")));
  $("#volume").value = settings.volume;
  $("#volume").oninput = e => { saveSettings({ volume: +e.target.value }); setVolume(settings.volume); };

  /* ---------- Recording ---------- */
  let take = null;                       // the recording in progress

  const clockText = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  function recordLabel() {
    $("#record span").textContent = take ? clockText(take.recorder.seconds()) : "";
    $("#record").setAttribute("aria-pressed", !!take);
    $("#record").ariaLabel = take ? "Stop recording" : "Record";
    if (take && take.recorder.seconds() >= MAX_MINUTES * 60) stopRecording();
  }

  function record() {
    try {
      const tap = tapSound();
      take = { tap, recorder: startRecording(tap.stream), timer: setInterval(recordLabel, 500) };
    } catch {
      ask("This browser could not start a recording.", []);
    }
    keepAwake(true);
    recordLabel();
  }

  async function stopRecording() {
    if (!take) return;
    const { recorder, tap, timer } = take;
    take = null;
    clearInterval(timer);
    recordLabel();
    keepAwake(melody.playing);
    const result = await recorder.stop();
    tap.close();
    showTake(result);
  }

  function showTake({ blob, extension, seconds }) {
    const dialog = $("#take");
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toLocaleString("sv").slice(0, 16).replace(":", ".");
    const name = el("input", { type: "text", value: `Singing bowls ${stamp}`, maxLength: 60 });
    const fileName = () => `${name.value.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "Singing bowls"}.${extension}`;
    const player = el("audio", { controls: true, src: url, onplay: () => setMelody(false) });
    const file = () => new File([blob], fileName(), { type: blob.type.split(";")[0] });
    let saved = false;
    const actions = [button("Download", () => {
      el("a", { href: url, download: fileName() }).click();
      saved = true;
    }, { className: "primary" })];
    if (navigator.canShare?.({ files: [file()] })) {
      actions.push(button("Share", async () => {
        try { await navigator.share({ files: [file()] }); saved = true; } catch { /* closed without sharing */ }
      }));
    }
    const close = button("Close", () => {
      if (!saved && !confirm("Close without saving this recording?")) return;
      dialog.close();
    });
    dialog.replaceChildren(el("h2", { textContent: "Your recording" }),
      el("p", { textContent: `${clockText(seconds)}, ${(blob.size / 1e6).toFixed(1)} MB` }),
      player, el("label", {}, "File name", name), el("div", { className: "row" }, ...actions, close));
    dialog.oncancel = e => e.preventDefault();      // Esc must not throw a recording away
    dialog.onclose = () => { player.pause(); URL.revokeObjectURL(url); };
    dialog.showModal();
  }

  $("#record").hidden = !canRecord();
  $("#record").onclick = () => (take ? stopRecording() : record());

  /* ---------- Settings ---------- */
  const panel = $("#settings"), field = name => panel.querySelector("form").elements[name];
  const showPause = () => ($("#pause-value").textContent = `${(+field("pause").value).toFixed(1)} s`);
  $("#open-settings").onclick = () => {
    for (const name of ["echo", "friction", "smooth", "moving"]) field(name).checked = settings[name];
    for (const name of ["pause", "minutes", "style"]) field(name).value = settings[name];
    showPause();
    panel.showModal();
  };
  field("pause").oninput = () => { showPause(); saveSettings({ pause: +field("pause").value }); };
  panel.addEventListener("change", e => {
    if (e.target.name === "style") saveSettings({ style: e.target.value });
    if (e.target.name === "minutes") {
      saveSettings({ minutes: +e.target.value });
      if (melody.playing) setMelody(true);
    }
  });
  field("moving").onchange = () => {
    saveSettings({ moving: field("moving").checked });
    water.setMoving(settings.moving);
  };
  for (const name of ["echo", "friction", "smooth"]) field(name).onchange = async () => {
    saveSettings({ [name]: field(name).checked });
    setMelody(false);
    stages.main.release();
    singing = null;
    await stopRecording();            // finish the file before the sound is rebuilt
    restartAudio();
  };

  addEventListener("keydown", e => {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (screen === "main" && !$("#dialog").open && m && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)
      stages.main.strike(m[1] - 1);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stages[screen]?.release();       // lift your finger; the melody plays on
    else if (melody.playing || take) keepAwake(true);             // the screen lock is dropped when hidden
  });

  show("main");
}
