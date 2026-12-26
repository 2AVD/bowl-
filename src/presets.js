// The stock bowls as plain data: one day in the mountains, from before dawn to night.
// diameter in cm, thickness in mm, unevenness 0..1 (how much it shimmers).
// Change diameter or thickness and the pitch follows.
const bowl = (id, name, diameter, thickness, metal, unevenness, description) =>
  ({ id, name, diameter, thickness, metal, unevenness, description });

export const PRESETS = [
  bowl("mountain", "Mountain", 27, 4.024, "bronze", 0.45,
    "Before dawn. The great bowl wakes first, slow and deep, while the valley is still dark."),
  bowl("river", "River", 22.5, 4.725, "copper", 0.55,
    "First light finds the water. Thick copper, warm and always moving."),
  bowl("hearth", "Hearth", 21, 4.709, "seven metals", 0.35,
    "A fire is lit and tea is poured. Sellers often tell of a blend of seven metals."),
  bowl("meadow", "Meadow", 17, 4.272, "brass", 0.3,
    "Late morning in the grass. Golden brass, open and easy."),
  bowl("wind", "Wind", 18, 5.359, "bronze", 0.6,
    "Afternoon on the ridge. A heavy wall and a wavering voice."),
  bowl("lark", "Lark", 12.6, 3.725, "brass", 0.25,
    "Evening song. A small, thin bowl that answers quickly."),
  bowl("star", "Star", 12, 3.582, "steel", 0.15,
    "Night returns. The smallest bowl leaves one clear point of light."),
];
