import { load } from "./store.js";
import { startUI } from "./ui.js";
import { loadSettings } from "./settings.js";
import { startWater } from "./water.js";

load();
loadSettings();
startWater(document.querySelector("#water"));
startUI();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
