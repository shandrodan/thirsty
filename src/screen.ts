import type { Dryness } from "./balance.ts";
/**
 * The front screen, drawn as pixels. Pure: the tests measure what this draws, the mockbar screens read it, and
 * tools/build-anims.mjs bakes the same frames into `.anim` files, so the bar and the tests cannot drift apart.
 *
 * Layout, 72 x 16:
 *   x 1..17   the plant (18 x 13) standing in the light pool
 *   x 22..71  the message: the hero word on rows 1-7, a quiet line under it on rows 9-13
 *
 * The direction is "lamp on a shelf": the hero word is the lamp. It runs a ramp from a pale tip to the state's colour,
 * a 1-2 px falloff ring sits above and beside it, and its light pools into a shelf under the sentence. The second
 * line never gets light of its own: it is grey, and the hero carries the colour.
 */
import { BIG, Canvas, drawPlant, PLANT_W, PLANT_X, PLANT_Y, SMALL, SOIL_Y } from "./art.ts";
import type { View } from "./view.ts";
import { message } from "./view.ts";

export const W = 72;
export const H = 16;
export const TEXT_X = 22;
/** The hero's top row and the line's. 7 + 1 + 5 rows fits the 16 with a row spare either side. */
export const HERO_Y = 1;
export const LINE_Y = 9;
const TEXT_RIGHT = 71;

export const WHITE = "#FFFFFFFF";
export const GREY = "#888888FF";
/** The second line at rest: grey, a touch warm, so it reads as an aside and not as a second hero. */
const ASIDE = "#8A8477";
/** A dim caption colour for the loading line. */
export const DIM = "#666666FF";

/** Each state's lamp: a pale tip, the colour, and the ring's colour. Green fine, amber water, pale blue rain. */
interface Lamp {
  readonly tip: string;
  readonly body: string;
  readonly ring: string;
}

const LAMPS: Record<string, Lamp> = {
  water: { tip: "#FFF4CC", body: "#C88A00", ring: "#FFC83A" },
  rain: { tip: "#F0FAFF", body: "#3E8CB8", ring: "#CFF2FF" },
  ok: { tip: "#E8FFD4", body: "#2E8C46", ring: "#8CFFC0" },
  none: { tip: "#B0B0B0", body: "#555555", ring: "#888888" },
};

/** The soil bar is blue: water. Never a track behind it. */
const SOIL = ["#0864B0", "#009CE8", "#5CD0FF", "#CFF2FF"];

export interface Front {
  /** Null while the first read is on its way. */
  readonly view: View | null;
  /** The watering animation's frame, 0..5, or null at rest. */
  readonly drops: number | null;
  /** A slow tick, so the dust mote can drift. Absent at rest draws the mote where it starts. */
  readonly tick?: number;
}

// ---------- Light ----------

const rgb = (c: string): number[] => {
  const n = parseInt(c.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const hx = (v: number[]): string =>
  "#" + v.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("");

/** `t` of the way from `a` to `b`. */
const mix = (a: string, b: string, t: number): string => {
  const x = rgb(a);
  const y = rgb(b);
  return hx([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

/** The same colour at `k` of its brightness: a dimmer LED, so it keeps its hue. */
const dim = (c: string, k: number): string => mix("#000000", c, k);

/** A ramp down a block of lit cells: bright at the top, falling off toward the bottom. */
function ramp(canvas: Canvas, x0: number, x1: number, y0: number, y1: number, top: string, bottom: string): void {
  const rows = Math.max(1, y1 - y0);
  for (let y = y0; y <= y1; y++) {
    const t = (y - y0) / rows;
    const c = mix(top, bottom, t);
    for (let x = x0; x <= x1; x++) if (canvas.get(x, y)) canvas.set(x, y, c);
  }
}

/**
 * A 1-2 px falloff ring of light above and beside a block of type: 40% at 1 px, then 14% (DESIGN.md, light falls off).
 * It sits outside the block, so the 1 px gaps between letters stay black and the word reads as letters in light. The
 * bottom gets no ring: the shelf under the sentence already catches that light, and the budget is spent on the hero.
 */
function ring(canvas: Canvas, x0: number, x1: number, y0: number, y1: number, colour: string): void {
  // Light sits above each lit column of the word, so it hugs the letters' tops: 34% above, 14% for the next row up.
  for (let x = x0; x <= x1; x++) {
    if (!canvas.get(x, y0)) continue;
    if (!canvas.get(x, y0 - 1)) canvas.set(x, y0 - 1, dim(colour, 0.34));
    if (!canvas.get(x, y0 - 2)) canvas.set(x, y0 - 2, dim(colour, 0.12));
  }
  // The ends: a 1 px shoulder down each side, so the light wraps rather than stopping on a straight edge.
  for (let y = y0; y <= y1; y++) {
    if (canvas.get(x0, y) && !canvas.get(x0 - 1, y)) canvas.set(x0 - 1, y, dim(colour, 0.26));
    if (canvas.get(x1, y) && !canvas.get(x1 + 1, y)) canvas.set(x1 + 1, y, dim(colour, 0.18));
  }
}

/** The pool under the sentence: a row touching the type's bottom, then a dimmer, narrower row below it. */
function shelf(canvas: Canvas, x0: number, x1: number, colour: string): void {
  for (let x = x0 + 3; x <= x1 - 3; x++) {
    const fromEnd = Math.min(x - x0 - 3, x1 - 3 - x);
    const tail = fromEnd < 7 ? 0.35 + 0.65 * (fromEnd / 7) : 1;
    canvas.set(x, 14, dim(colour, 0.42 * tail));
  }
  const a = x0 + 5;
  const b = x1 - 5;
  for (let x = a; x <= b; x++) {
    const fromEnd = Math.min(x - a, b - x);
    canvas.set(x, 15, fromEnd < 2 ? mix(colour, "#FFFFFF", 0.35) : dim(colour, 0.14));
  }
}

/** The plant with volume: the lit top-right edge of the leaves and the pot's rim, and shade along the bottom-left. */
function litPlant(canvas: Canvas, look: Dryness): void {
  const glare = "#FFE0B0";
  drawPlant(canvas, look, PLANT_X, PLANT_Y);
  for (const [y0, y1, pale, shade] of [[PLANT_Y, PLANT_Y + 7, 0.3, 0.4], [PLANT_Y + 9, PLANT_Y + 12, 0.42, 0.52]] as const) {
    const cells: [number, number, string][] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = PLANT_X; x < PLANT_X + PLANT_W; x++) {
        const c = canvas.get(x, y);
        if (c) cells.push([x, y, c]);
      }
    }
    for (const [x, y, c] of cells) {
      if (!canvas.get(x, y - 1) || !canvas.get(x + 1, y)) canvas.set(x, y, mix(c, glare, pale));
      else if (!canvas.get(x, y + 1) || !canvas.get(x - 1, y)) canvas.set(x, y, mix(c, "#000000", shade));
    }
  }
}

// ---------- Water ----------

/** The watering picture: a blue waterline across the front under the pot, rising with the drops, and one drop falling. */
function waterline(canvas: Canvas, k: number): void {
  // 0..5: the sheet climbs from one wet row to three, then the last frame lets it settle away.
  const depth = k < 2 ? 1 : k < 4 ? 2 : k === 4 ? 3 : 2;
  const W1 = "#0A6CAC";
  for (let d = 0; d < depth; d++) {
    const y = SOIL_Y - d;
    const k2 = d === 0 ? 1 : d === 1 ? 0.44 : 0.16;
    for (let x = 0; x < W; x++) {
      const fromEnd = Math.min(x, W - 1 - x);
      const tail = fromEnd < 10 ? 0.2 + 0.8 * (fromEnd / 10) : 1;
      // Right under the pot the water is palest: that is where the light and the drops land.
      const under = x > PLANT_X && x < PLANT_X + PLANT_W - 1 && d === 0;
      canvas.set(x, y, dim(under ? "#5CD0FF" : W1, k2 * tail));
    }
  }
  // The sheet breaks on the pot: a hot pixel at each side of it.
  for (const x of [PLANT_X - 1, PLANT_X + PLANT_W]) canvas.set(x, SOIL_Y, "#CFF2FF");
  // One drop falling onto the soil: pale head, dark tail.
  const dropX = [5, 9, 13][k % 3];
  const y = PLANT_Y + 3 + k * 2;
  if (y < SOIL_Y) {
    canvas.set(dropX, y, "#CFF2FF");
    canvas.set(dropX, y - 1, "#5CD0FF");
    canvas.set(dropX, y - 2, "#0A5C8C");
  }
}

/** The soil bar: water left before it needs watering, blue with a hot right edge. No track when empty. */
function soilBar(canvas: Canvas, level: number): void {
  const cells = level <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, level) * PLANT_W));
  for (let i = 0; i < cells; i++) {
    const behind = cells - 1 - i;
    canvas.set(PLANT_X + i, SOIL_Y, behind === 0 ? SOIL[3] : behind === 1 ? SOIL[2] : behind < 7 ? SOIL[1] : SOIL[0]);
  }
}

// ---------- The whole front ----------

/** The message in the hero face and the line under it. */
export function heroWords(v: View): { hero: string; line: string } {
  return message(v);
}

/**
 * The dust mote: one dim pixel drifting right to left over the plant only, so it never crosses the words. It crosses
 * in about 36 s and sits at about a third of a lit LED, so at rest the screen still reads as a still picture.
 */
function mote(canvas: Canvas, tick: number): void {
  const span = 18;
  const x = 19 - (Math.floor(tick / 2) % span);
  const y = PLANT_Y + 1 + (Math.floor(tick / 18) % 4);
  // One dim pixel, only where nothing is drawn: a mote in front of a leaf would read as a lit pixel of the plant.
  if (!canvas.get(x, y)) canvas.set(x, y, "#39321A");
}

/** The whole front. */
export function drawFront(canvas: Canvas, front: Front): void {
  const v = front.view;
  if (v === null) {
    // Loading: the plant in grey, and a dash where the message lands. Never a blank screen.
    drawPlant(canvas, null, PLANT_X, PLANT_Y);
    const c2 = TEXT_X + Math.round((TEXT_RIGHT - TEXT_X) / 2);
    canvas.text(BIG, "-", c2 - 2, HERO_Y, DIM);
    const lw = canvas.measure(SMALL, "LOOKING");
    canvas.text(SMALL, "LOOKING", c2 - Math.round(lw / 2), LINE_Y, DIM);
    canvas.rect(PLANT_X, SOIL_Y, PLANT_W, 1, "#1A1A1A");
    return;
  }

  // The plant shows the real dryness; while the water arrives it already stands up.
  litPlant(canvas, front.drops !== null ? 0 : v.dryness);
  if (front.drops !== null) {
    // Watering: the sheet rises under the pot while the drops fall, and the plant straightens as it arrives.
    waterline(canvas, front.drops);
  } else {
    soilBar(canvas, v.soil);
  }

  const { hero, line } = heroWords(v);
  const lamp = LAMPS[v.verdict] ?? LAMPS.none;
  const centre = TEXT_X + Math.round((TEXT_RIGHT - TEXT_X) / 2);
  const heroW = canvas.measure(BIG, hero);
  const lineW = canvas.measure(SMALL, line);
  const hx = centre - Math.round(heroW / 2);
  const lx = centre - Math.round(lineW / 2);

  canvas.text(BIG, hero, hx, HERO_Y, lamp.body);
  ramp(canvas, hx, hx + heroW - 1, HERO_Y, HERO_Y + 6, lamp.tip, lamp.body);
  ring(canvas, hx, hx + heroW - 1, HERO_Y, HERO_Y + 6, lamp.ring);

  // The second line is grey and gets no light of its own: the hero carries the colour.
  canvas.text(SMALL, line, lx, LINE_Y, v.verdict === "ok" ? GREY : ASIDE);
  // The pool sits under the sentence: the lamp's light reaching the shelf. While watering, the water is the floor.
  if (front.drops === null) {
    shelf(canvas, lx - 3, lx + lineW + 2, lamp.ring);
    mote(canvas, front.tick ?? 0);
  }
}

/** Statics of the drawing that the tests hold the design to. */
export const FRONT = {
  width: W,
  height: H,
  textX: TEXT_X,
  heroY: HERO_Y,
  lineY: LINE_Y,
  plantX: PLANT_X,
  plantY: PLANT_Y,
  soilY: SOIL_Y,
  /** The resting budget from PROTOTYPE.md Rule 1: 30% of 1152 LEDs. */
  litLimit: 345,
} as const;
