/**
 * The front's pixels: the plant in its four states, the pot, the cloud, two pixel faces and a 72x16 canvas that
 * becomes one XPM2 element. Pure, and also imported by tools/build-art.mjs, so the animations and the resting screen
 * are drawn from the same sprites.
 */
import type { Dryness } from "./balance.ts";

export const W = 72;
export const H = 16;

/** Where the plant sprite sits, and the soil bar under it. */
export const PLANT_X = 1;
export const PLANT_Y = 1;
export const PLANT_W = 18;
export const SOIL_Y = 15;
/** The message column: 22 to 71. The hero word on rows 2-8, the line under it on rows 10-14. */
export const TEXT_X = 22;
export const TEXT_RIGHT = 71;
export const BIG_Y = 2;
export const SMALL_Y = 10;

// ---------- Plant ----------

// 18 x 13. P petal, C flower centre, S stem, L leaf, H leaf light.
const FOLIAGE: readonly (readonly string[])[] = [
  [
    "........PPP.......",
    ".......PPCPP......",
    "........PPP.......",
    "..HH.....S....HH..",
    "..LHHH...S..HHHL..",
    "..LLLHH..S.HHLLL..",
    "...LLLLH.S.LLLL...",
    "....LLLL.SLLLL....",
    "......LLLSLL......",
    "..................",
    "..................",
    "..................",
    "..................",
  ],
  [
    "..................",
    "..........PPP.....",
    ".........PPCPP....",
    "..........PPP.....",
    "..........S.......",
    ".HH......S.....HH.",
    ".LHHHH...S..HHHHL.",
    "..LLLLHH.SHHLLLL..",
    "....LLLLLSLLLL....",
    "..................",
    "..................",
    "..................",
    "..................",
  ],
  [
    "..................",
    "..................",
    "..................",
    "..........SSS.....",
    ".........S...S....",
    ".........S...PPP..",
    "....HHH..S..PPCPP.",
    "..HHHLLH.SHHHPPP..",
    ".HLLL.LLLSLLLHH...",
    ".LL...........LLH.",
    ".L............LL..",
    "..................",
    "..................",
  ],
  [
    "..................",
    "..................",
    "..................",
    "..................",
    "..................",
    "..........SSSS....",
    "...HHHH..S....S...",
    "..HLLLLL.S.LLLLS..",
    ".HL......S......S.",
    ".L.............PPP",
    "...............PCP",
    "................P.",
    "..................",
  ],
];

// Terracotta, lit from the top right. R rim, T body, D shade.
const POT: readonly string[] = [
  "....DRRRRRRRRR....",
  ".....DTTTTTTR.....",
  ".....DTTTTTTR.....",
  "......DTTTTT......",
];
const POT_ROW = 9;

type Palette = Record<string, string>;

const POT_COLOURS: Palette = { R: "#F08A4A", T: "#B8521F", D: "#6E2C10" };

/** Green, a duller green, yellow-green, amber. State also shows in the shape. */
const LEAVES: readonly Palette[] = [
  { P: "#FF5FA8", C: "#FFE04A", S: "#1C8A3A", L: "#22B84E", H: "#6CF08A" },
  { P: "#F7629E", C: "#FFD24A", S: "#3A8226", L: "#52AC30", H: "#A4E864" },
  { P: "#D86A82", C: "#E0A83A", S: "#6E7818", L: "#98A81C", H: "#DCE640" },
  // Dry straw, kept clear of the terracotta pot so the wilted plant still reads as a plant.
  { P: "#9A5A6A", C: "#B08A30", S: "#6E5A14", L: "#B89A2A", H: "#E8D050" },
];

const GREY_PLANT: Palette = {
  P: "#4A4A4A", C: "#5A5A5A", S: "#2E2E2E", L: "#333333", H: "#454545", R: "#505050", T: "#333333", D: "#222222",
};

export const CLOUD: readonly string[] = [
  ".....ggg......",
  "...ggggGG.gg..",
  ".ggggGGGGGGGg.",
  "..gggggggggg..",
];
export const CLOUD_COLOURS: Palette = { g: "#6E7E96", G: "#B4C4DC" };

/** The pot and the plant in it, as sprite cells. `look` null draws the grey loading plant. */
export function drawPlant(canvas: Canvas, look: Dryness | null, ox = PLANT_X, oy = PLANT_Y): void {
  canvas.sprite(POT, ox, oy + POT_ROW, look === null ? GREY_PLANT : POT_COLOURS);
  canvas.sprite(FOLIAGE[look ?? 0], ox, oy, look === null ? GREY_PLANT : LEAVES[look]);
}

/** The soil bar: water left before it needs watering, blue with a hot right edge. No track when empty. */
export function drawSoil(canvas: Canvas, level: number, ox = PLANT_X, y = SOIL_Y): void {
  const width = level <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, level) * PLANT_W));
  for (let i = 0; i < width; i++) {
    const behind = width - 1 - i;
    const colour = behind === 0 ? "#CFF2FF" : behind === 1 ? "#5CD0FF" : behind < 7 ? "#009CE8" : "#0864B0";
    canvas.set(ox + i, y, colour);
  }
}

// ---------- Pixel faces ----------

type Face = Record<string, readonly string[]>;

const face = (source: Record<string, string>): Face => {
  const out: Face = {};
  for (const key of Object.keys(source)) out[key] = source[key].split("/");
  return out;
};

/** 7 rows, 2 px stems: the one word you read from across the room. */
export const BIG: Face = face({
  A: ".####./##..##/##..##/######/##..##/##..##/##..##",
  D: "####../##.##./##..##/##..##/##..##/##.##./####..",
  E: "#####/##.../##.../####./##.../##.../#####",
  F: "#####/##.../##.../####./##.../##.../##...",
  G: ".####./##..##/##..../##.###/##..##/##..##/.####.",
  H: "##..##/##..##/##..##/######/##..##/##..##/##..##",
  I: "##/##/##/##/##/##/##",
  K: "##..##/##.##./####../###.../####../##.##./##..##",
  L: "##.../##.../##.../##.../##.../##.../#####",
  M: "##...##/###.###/#######/##.#.##/##...##/##...##/##...##",
  N: "##..##/###.##/###.##/######/##.###/##.###/##..##",
  O: ".####./##..##/##..##/##..##/##..##/##..##/.####.",
  R: "#####./##..##/##..##/#####./####../##.##./##..##",
  S: ".#####/##..../##..../.####./....##/....##/#####.",
  T: "######/..##../..##../..##../..##../..##../..##..",
  U: "##..##/##..##/##..##/##..##/##..##/##..##/.####.",
  W: "##....##/##....##/##....##/##.##.##/##.##.##/########/.##..##.",
  Y: "##..##/##..##/##..##/.####./..##../..##../..##..",
  "0": ".####./##..##/##..##/##..##/##..##/##..##/.####.",
  "1": "..##../.###../..##../..##../..##../..##../.####.",
  "2": ".####./##..##/....##/...##./..##../.##.../######",
  "3": "#####./....##/....##/.####./....##/....##/#####.",
  "4": "...##./..###./.#.##./##.##./######/...##./...##.",
  "5": "######/##..../#####./....##/....##/##..##/.####.",
  "6": ".####./##..../##..../#####./##..##/##..##/.####.",
  "7": "######/....##/...##./..##../.##.../.##.../.##...",
  "8": ".####./##..##/##..##/.####./##..##/##..##/.####.",
  "9": ".####./##..##/##..##/.#####/....##/....##/.####.",
  ".": "../../../../../../##/##",
  "-": "..../..../..../####/..../..../....",
  " ": ".../.../.../.../.../.../...",
});

/** 5 rows, 1 px stems: the line under the word. */
export const SMALL: Face = face({
  A: ".#./#.#/###/#.#/#.#",
  B: "##./#.#/##./#.#/##.",
  C: ".##/#../#../#../.##",
  D: "##./#.#/#.#/#.#/##.",
  E: "###/#../##./#../###",
  F: "###/#../##./#../#..",
  G: ".##/#../#.#/#.#/.##",
  H: "#.#/#.#/###/#.#/#.#",
  I: "#/#/#/#/#",
  J: "..#/..#/..#/#.#/.#.",
  K: "#.#/#.#/##./#.#/#.#",
  L: "#../#../#../#../###",
  M: "#...#/##.##/#.#.#/#...#/#...#",
  N: "#..#/##.#/#.##/#..#/#..#",
  O: ".#./#.#/#.#/#.#/.#.",
  P: "##./#.#/##./#../#..",
  Q: ".#./#.#/#.#/##./.##",
  R: "##./#.#/##./#.#/#.#",
  S: ".##/#../.#./..#/##.",
  T: "###/.#./.#./.#./.#.",
  U: "#.#/#.#/#.#/#.#/###",
  V: "#.#/#.#/#.#/#.#/.#.",
  W: "#...#/#...#/#.#.#/##.##/#...#",
  X: "#.#/#.#/.#./#.#/#.#",
  Y: "#.#/#.#/.#./.#./.#.",
  Z: "###/..#/.#./#../###",
  "0": "###/#.#/#.#/#.#/###",
  "1": ".#./##./.#./.#./###",
  "2": "##./..#/.#./#../###",
  "3": "##./..#/.#./..#/##.",
  "4": "#.#/#.#/###/..#/..#",
  "5": "###/#../##./..#/##.",
  "6": ".##/#../###/#.#/###",
  "7": "###/..#/..#/.#./.#.",
  "8": "###/#.#/###/#.#/###",
  "9": "###/#.#/###/..#/##.",
  "+": ".../.#./###/.#./...",
  "-": ".../.../###/.../...",
  ".": "./././././#",
  " ": "./././././.",
});

/** Width in pixels, with 1 px between letters. */
export function measure(font: Face, text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const glyph = font[text[i]];
    if (glyph) width += glyph[0].length + 1;
  }
  return Math.max(0, width - 1);
}

// ---------- Canvas ----------

const CODES = "abcdefghijklmnopqrstuvwxyzABCDEF";

/** A 72x16 picture; "" is an unlit LED. */
export class Canvas {
  readonly cells: string[];
  readonly width: number;
  readonly height: number;

  constructor(width = W, height = H) {
    this.width = width;
    this.height = height;
    this.cells = [];
    for (let i = 0; i < width * height; i++) this.cells.push("");
  }

  set(x: number, y: number, colour: string): void {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) this.cells[y * this.width + x] = colour;
  }

  get(x: number, y: number): string {
    return this.cells[y * this.width + x] || "";
  }

  /** A filled run of cells, for tracks and rules. */
  rect(x: number, y: number, width: number, height: number, colour: string): void {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) this.set(x + i, y + j, colour);
  }

  sprite(rows: readonly string[], x: number, y: number, palette: Palette): void {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      for (let i = 0; i < row.length; i++) {
        const colour = palette[row[i]];
        if (colour) this.set(x + i, y + j, colour);
      }
    }
  }

  /** Draws with 1 px between letters; returns the width. */
  text(font: Face, text: string, x: number, y: number, colour: string): number {
    let at = x;
    for (let i = 0; i < text.length; i++) {
      const glyph = font[text[i]];
      if (!glyph) continue;
      this.sprite(glyph, at, y, { "#": colour });
      at += glyph[0].length + 1;
    }
    return Math.max(0, at - x - 1);
  }

  /** Width in px of a string in one of the pixel faces, 1 px between letters. */
  measure(font: Face, text: string): number {
    let width = 0;
    for (let i = 0; i < text.length; i++) {
      const glyph = font[text[i]];
      if (glyph) width += glyph[0].length + 1;
    }
    return Math.max(0, width - 1);
  }

  lit(): number {
    let n = 0;
    for (const c of this.cells) if (c) n++;
    return n;
  }

  /** One XPM2 image. The firmware takes at most 32 colours, "none" included. */
  xpm(): string {
    const colours: string[] = [];
    for (const c of this.cells) if (c && colours.indexOf(c) < 0) colours.push(c);

    // Over the limit, the most used colours are kept and the rest fold into the nearest of them, so a busy frame
    // (the watering, with its water, drops and ramps) loses shades instead of turning blue water amber.
    let map = colours;
    if (colours.length > 31) {
      const use = new Map<string, number>();
      for (const c of this.cells) if (c) use.set(c, (use.get(c) ?? 0) + 1);
      const keep = colours.slice().sort((a, b) => (use.get(b) ?? 0) - (use.get(a) ?? 0)).slice(0, 31);
      map = colours.map((c) => {
        if (keep.indexOf(c) >= 0) return c;
        let best = keep[0];
        let least = Infinity;
        for (const k of keep) {
          const a = parseInt(c.slice(1, 7), 16);
          const b = parseInt(k.slice(1, 7), 16);
          const d = Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
          if (d < least) {
            least = d;
            best = k;
          }
        }
        return best;
      });
    }

    const palette: string[] = [];
    for (const c of map) if (c && palette.indexOf(c) < 0) palette.push(c);
    const code = new Map<string, string>();
    palette.forEach((c, i) => code.set(c, CODES[Math.min(i, 30)]));
    // The colour each cell is actually drawn with: the original where it was kept, else the one it folded into.
    const folded = new Map<string, string>();
    colours.forEach((c, i) => folded.set(c, map[i]));

    const rows: string[] = [];
    for (let y = 0; y < this.height; y++) {
      let row = "";
      for (let x = 0; x < this.width; x++) {
        const c = this.cells[y * this.width + x];
        row += c ? code.get(folded.get(c) ?? c) : ".";
      }
      rows.push(row);
    }
    const used = palette.slice(0, 31).map((c) => `${code.get(c)} c ${c.slice(0, 7)}`); // XPM takes #RRGGBB only, never alpha
    return ["! XPM2", `${this.width} ${this.height} ${used.length + 1} 1`, ". c none", ...used, ...rows].join("\n");
  }
}

// ---------- Water ----------

/** The cloud that sits over the plant when rain is coming: 6 x 4, lit from the top right. */
export const CLOUD_SMALL: readonly string[] = ["..gg..", ".gGGg.", "gGGGGg", ".gggg."];

/** Drops falling on the pot, 5 frames: `k` is 0 to 4, the drop's height above the soil. */
export const DROPS: readonly { x: number; y: number }[] = [
  { x: 5, y: 0 },
  { x: 9, y: 0 },
  { x: 13, y: 0 },
];

/** The watering picture at frame `k` (0..7): drops falling, the brightest at the soil. */
export function drawDrops(canvas: Canvas, k: number): void {
  for (let i = 0; i < DROPS.length; i++) {
    const start = i * 2;
    const t = k - start;
    if (t < 0 || t > 4) continue;
    const drop = DROPS[i];
    // The drop falls: 0 at the top, 4 at the pot. Its head is pale, the tail darker.
    const y = PLANT_Y + drop.y + t * 3;
    canvas.set(drop.x, y, "#CFF2FF");
    canvas.set(drop.x, y - 1, "#5CD0FF");
    canvas.set(drop.x, y - 2, "#0A5C8C");
  }
}

/** The plant's lit-cell count is what the 345-pixel resting budget is spent on: tests measure it. */
export function plantPixels(): number {
  const canvas = new Canvas();
  drawPlant(canvas, 0);
  return canvas.lit();
}
