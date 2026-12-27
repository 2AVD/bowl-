// Ready-made sets: which stock bowls sit together on the main screen.
// All bowls are tuned to one five-note scale, so any mix sounds in tune.
export const STOCK_SETS = [
  { id: "day", name: "A day in the mountains", bowls: ["mountain", "river", "hearth", "meadow", "wind", "lark"],
    description: "Six voices, from before dawn to evening." },
  { id: "rest", name: "Deep rest", bowls: ["mountain", "river", "hearth"],
    description: "Three low, slow bowls for the end of the day." },
  { id: "morning", name: "Morning light", bowls: ["meadow", "wind", "lark", "star"],
    description: "Four small, bright bowls to start gently." },
  { id: "all", name: "Dawn to night", bowls: ["mountain", "river", "hearth", "meadow", "wind", "lark", "star"],
    description: "The whole story, with Star at the close." },
];
