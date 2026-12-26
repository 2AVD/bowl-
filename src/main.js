import { load } from "./store.js";
import { startUI } from "./ui.js";
import { loadSettings, settings } from "./settings.js";
import { startWater } from "./water.js";

load();
loadSettings();
startUI(startWater(document.querySelector("#water"), settings.moving));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
