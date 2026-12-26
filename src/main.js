import { load } from "./store.js";
import { startUI } from "./ui.js";

load();
startUI();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
