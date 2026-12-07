#!/usr/bin/env node
/**
 * Three design directions for the front and back of Thirsty, as PNGs in prototype/directions/.
 *
 *   node tools/directions.mjs          writes <name>-front.png and <name>-back.png
 *
 * Modelled on tools/preview.mjs: the front is drawn on src/art.ts's Canvas with its own sprites and drawn through
 * mockbar's rasterizer, so the pixels are the bar's pixels. Each direction is the main "WATER TONIGHT" state with
 * the wilted plant, so the directions compare like with like.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderDisplayToPng } from "../../../tools/mockbar/rasterizer.mjs";
import { PLANTS, addDays } from "../src/balance.ts";
import { Canvas, drawPlant, BIG, SMALL, PLANT_W, PLANT_X, PLANT_Y, SOIL_Y } from "../src/art.ts";
import { view } from "../src/view.ts";
import { verdictText } from "../src/back.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "prototype", "directions");
const TODAY = "2026-12-08";
const NOW = Date.parse(`${TODAY}T19:40:00Z`);

// ---------- Colour ----------

const rgb = (c) => {
  const n = parseInt(c.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hx = (r, g, b) =>
  "#" +
  [r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("");
/** `t` of the way from `a` to `b`. */
const mix = (a, b, t) => {
  const x = rgb(a);
  const y = rgb(b);
  return hx(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
};
/** The same colour at `k` of its brightness: a dimmer LED, so it keeps its hue. */
const dim = (c, k) => mix("#000000", c, k);

// ---------- Light ----------

/**
 * A 1–2 px falloff ring of `colour` around the silhouette in `box`: 40% at 1 px, then 14% at 2 px (DESIGN.md, light
 * falls off). `sides` picks which sides glow, and `r2 = 0` leaves a single row.
 *
 * The ring is drawn outside the box, never between glyphs: at 1 px letter spacing a per-glyph glow fills the gaps
 * and the word reads as one solid panel of light instead of letters sitting in light.
 */
function halo(canvas, box, colour, r1 = 0.4, r2 = 0.14, sides = "tblr") {
  const near = dim(colour, r1);
  const far = dim(colour, r2);
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
    if (canvas.get(x, y)) return;
    canvas.set(x, y, c);
  };
  for (let d = 1; d <= 2; d++) {
    if (d === 2 && r2 <= 0) break;
    const c = d === 1 ? near : far;
    if (sides.includes("t")) for (let x = box.x0; x <= box.x1; x++) put(x, box.y0 - d, c);
    if (sides.includes("b")) for (let x = box.x0; x <= box.x1; x++) put(x, box.y1 + d, c);
    if (sides.includes("l")) for (let y = box.y0; y <= box.y1; y++) put(box.x0 - d, y, c);
    if (sides.includes("r")) for (let y = box.y0; y <= box.y1; y++) put(box.x1 + d, y, c);
  }
  // The corners: one cell at each, at the far value, so the ring does not end in a sharp square.
  if (r2 > 0) {
    for (const [x, y] of [[box.x0 - 1, box.y0 - 1], [box.x1 + 1, box.y0 - 1], [box.x0 - 1, box.y1 + 1], [box.x1 + 1, box.y1 + 1]]) {
      put(x, y, far);
    }
  }
}

/**
 * Volume: the top and right edge of every lit cell in `box` catches the light, the bottom and left edge falls into
 * shade. Inner shadow and bevel in one pass, like the pot's rim.
 */
function bevel(canvas, box, pale = "#FFFFFF", shade = 0.45, lift = 0.55) {
  const cells = [];
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const c = canvas.get(x, y);
      if (c) cells.push([x, y, c]);
    }
  }
  for (const [x, y, c] of cells) {
    const up = canvas.get(x, y - 1);
    const right = canvas.get(x + 1, y);
    const down = canvas.get(x, y + 1);
    const left = canvas.get(x - 1, y);
    if (!up || !right) canvas.set(x, y, mix(c, pale, lift));
    else if (!down || !left) canvas.set(x, y, mix(c, "#000000", shade));
  }
}

/** A rectangle of cells: where a light recipe may draw. */
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });

/** Light pooling under the subject: a band of rows off `yBottom`, each narrower and dimmer, with 3 px hot ends. */
function floorOfLight(canvas, x0, x1, colour, { yBottom = 15, rows = [[0, 1, 0, 3], [1, 0.4, 2, 0], [2, 0.14, 4, 0]] } = {}) {
  for (const [dy, k, inset, hot] of rows) {
    const y = yBottom - dy;
    if (y < 0 || y >= canvas.height) continue;
    const a = x0 + inset;
    const b = x1 - inset;
    for (let x = a; x <= b; x++) {
      // The last 6 px at each end taper: the pool fades to black instead of stopping at a wall.
      const fromEnd = Math.min(x - a, b - x);
      const tail = fromEnd < 6 ? 0.3 + 0.7 * (fromEnd / 6) : 1;
      if (hot > 0 && fromEnd < hot) canvas.set(x, y, mix(colour, "#FFFFFF", 0.6));
      else canvas.set(x, y, dim(colour, k * tail));
    }
  }
}

// ---------- Text ----------

/** "WATER" over "TONIGHT", centred in the message column, the way src/screen.ts places it. */
function heroText(canvas, hero, line, colour, lineColour, { x0 = 22, x1 = 71, heroY = 2, lineY = 10 } = {}) {
  const centre = x0 + Math.round((x1 - x0) / 2);
  const heroW = canvas.measure(BIG, hero);
  const lineW = canvas.measure(SMALL, line);
  canvas.text(BIG, hero, centre - Math.round(heroW / 2), heroY, colour);
  canvas.text(SMALL, line, centre - Math.round(lineW / 2), lineY, lineColour);
  return { heroW, lineW, hx: centre - Math.round(heroW / 2), lx: centre - Math.round(lineW / 2) };
}

/** Recolour every lit cell in a box by row: a ramp down the glyphs, bright at the top (DESIGN.md: light falls off). */
function rampRows(canvas, box, top, bottom, rows = 7) {
  for (let y = box.y0; y <= box.y1; y++) {
    const t = Math.max(0, Math.min(1, (y - box.y0) / Math.max(1, rows - 1)));
    for (let x = box.x0; x <= box.x1; x++) {
      const cell = canvas.get(x, y);
      if (cell) canvas.set(x, y, mix(top, bottom, t));
    }
  }
}

/** Light spilling down off a word: 1–2 rows under it at 30% then 11%, narrowing, so the word sits over its own glow. */
function spill(canvas, x0, x1, y, colour, rows = [[1, 0.3, 1], [2, 0.11, 3]]) {
  for (const [dy, k, inset] of rows) {
    const a = x0 + inset;
    const b = x1 - inset;
    for (let xx = a; xx <= b; xx++) {
      const fromEnd = Math.min(xx - a, b - xx);
      const tail = fromEnd < 5 ? 0.35 + 0.65 * (fromEnd / 5) : 1;
      canvas.set(xx, y + dy, dim(colour, k * tail));
    }
  }
}

/**
 * A 1 px contour round a shape: the gaps inside it stay black, and no straight rule is drawn across the top or the
 * side, so the plant gets light on its own edge and not a frame around it. Used where a box ring would read as a panel.
 */
function contour(canvas, box, colour, k = 0.4) {
  const c = dim(colour, k);
  const lit = (x, y) => box.x0 <= x && x <= box.x1 && box.y0 <= y && y <= box.y1 && canvas.get(x, y) !== "";
  const out = [];
  for (let y = box.y0 - 1; y <= box.y1 + 1; y++) {
    for (let x = box.x0 - 1; x <= box.x1 + 1; x++) {
      if (canvas.get(x, y)) continue;
      const touches = lit(x - 1, y) || lit(x + 1, y) || lit(x, y - 1) || lit(x, y + 1);
      if (touches) out.push([x, y]);
    }
  }
  for (const [x, y] of out) canvas.set(x, y, c);
}

/** Put the plant in it, with its own volume: rim light and shade on the leaves, the pot's lip lit. */
function planted(canvas, { glare = "#FFE8C0", shade = 0.34, pale = 0.26 } = {}) {
  drawPlant(canvas, 3, PLANT_X, PLANT_Y);
  bevel(canvas, box(PLANT_X, PLANT_Y, PLANT_X + PLANT_W - 1, PLANT_Y + 7), glare, shade, pale);
  bevel(canvas, box(PLANT_X, PLANT_Y + 9, PLANT_X + PLANT_W - 1, PLANT_Y + 12), glare, shade + 0.12, pale + 0.12);
}

// ---------- Directions ----------

const AMBER = "#FFC83A";
const POT_GLOW = "#F08A4A";

/**
 * A, "Lamp on a shelf": the word is the lamp. It runs a pale-to-amber ramp with a 2 px falloff ring, and its light
 * pools into a shelf on the bottom two rows that the sentence sits on. The plant is lit by the same lamp from the
 * right, so its top and right edges catch the warm light.
 */
function frontLamp(canvas) {
  planted(canvas, { glare: "#FFE0B0", shade: 0.4, pale: 0.3 });
  floorOfLight(canvas, PLANT_X - 1, PLANT_X + PLANT_W, AMBER, { yBottom: 15, rows: [[0, 0.45, 1, 2], [1, 0.16, 2, 0]] });

  const t = heroText(canvas, "WATER", "TONIGHT", AMBER, "#FFFFFF", { heroY: 1, lineY: 9 });
  rampRows(canvas, box(t.hx, 1, t.hx + t.heroW - 1, 7), "#FFF4CC", "#C88A00", 7);
  halo(canvas, box(t.hx, 1, t.hx + t.heroW - 1, 7), AMBER, 0.26, 0, "t");
  floorOfLight(canvas, t.hx - 2, t.hx + t.heroW + 1, AMBER, { yBottom: 15, rows: [[0, 0.4, 0, 4], [1, 0.14, 3, 0]] });
}

/**
 * B, "Halo pot": the plant is the lamp. A warm ring falls off around the whole plant, and the pool under the pot is
 * the only light on the floor. The word is white and pressed to the right edge so the eye reaches the dying plant
 * first: the instruction is a caption, not the hero.
 */
function frontHalo(canvas) {
  planted(canvas, { glare: "#FFE2B0", shade: 0.42, pale: 0.3 });
  // Light from the top right: a hot rim on the pot's own top edge and right side, not a ring around the plant.
  const potTop = PLANT_Y + 9;
  for (let x = PLANT_X; x < PLANT_X + PLANT_W; x++) {
    const c = canvas.get(x, potTop);
    if (c) canvas.set(x, potTop, mix(c, "#FFE2B0", 0.5));
  }
  floorOfLight(canvas, PLANT_X - 1, PLANT_X + PLANT_W, POT_GLOW, { yBottom: 15, rows: [[0, 1, 0, 3], [1, 0.4, 1, 0], [2, 0.14, 2, 0]] });
  // The pool's far end, past the plant, at 14%: the light spreads further than the pot.
  for (let x = PLANT_X + PLANT_W + 2; x < PLANT_X + PLANT_W + 9; x++) {
    canvas.set(x, 15, dim(POT_GLOW, 0.18 * (1 - (x - PLANT_X - PLANT_W - 2) / 8)));
  }

  const heroW = canvas.measure(BIG, "WATER");
  const lineW = canvas.measure(SMALL, "TONIGHT");
  const hx = 71 - heroW;
  const lx = 71 - lineW;
  canvas.text(BIG, "WATER", hx, 1, "#FFFFFF");
  rampRows(canvas, box(hx, 1, 71, 7), "#FFFFFF", "#9A9A9A", 7);
  canvas.rect(lx, 9, lineW, 1, dim(AMBER, 0.5));
  canvas.text(SMALL, "TONIGHT", lx, 10, AMBER);
}

/**
 * C, "Waterline": the bar is a vase on water. A blue waterline runs the whole width on row 14 with the pot standing
 * in it and its dim reflection in the row below, and the word floats above the water in white with a cold rim, so
 * the screen is a scene rather than a label.
 */
function frontWaterline(canvas) {
  // The water first: the surface is the bright row, and it falls off into black on the row below.
  const W1 = "#0A6CAC";
  for (let x = 0; x < 72; x++) {
    const fromEnd = Math.min(x, 71 - x);
    const tail = fromEnd < 10 ? 0.2 + 0.8 * (fromEnd / 10) : 1;
    canvas.set(x, 14, dim(W1, 0.85 * tail));
    canvas.set(x, 15, dim(W1, 0.22 * tail));
  }
  planted(canvas, { glare: "#D8F0FF", shade: 0.45, pale: 0.28 });

  // The water breaks on the pot: a hot pixel and a pale one either side of it, and its reflection under it.
  for (const x of [PLANT_X - 1, PLANT_X + PLANT_W]) {
    canvas.set(x, 14, "#5CD0FF");
    canvas.set(x, 15, "#CFF2FF");
  }
  for (let x = PLANT_X; x < PLANT_X + PLANT_W; x++) {
    const c = canvas.get(x, 13);
    if (c) canvas.set(x, 15, dim(c, 0.4));
  }

  const t = heroText(canvas, "WATER", "TONIGHT", "#FFFFFF", "#CFF2FF", { heroY: 0, lineY: 8 });
  rampRows(canvas, box(t.hx, 0, t.hx + t.heroW - 1, 6), "#FFFFFF", "#C9D8E4", 7);
  halo(canvas, box(t.hx, 0, t.hx + t.heroW - 1, 6), "#FFFFFF", 0.2, 0, "t");
}

// ---------- Backs ----------
//
// The back is 160 x 80 in 16 greys, and it is where the light depth shows as material: panels sunk into the surface,
// a drop shadow under every block of type, a ramp on the panels' edges. Same information on all three, three
// different ways of laying it on the surface.

const BW = 160;
const BH = 80;
const G16 = [
  "#000000", "#111111", "#222222", "#333333", "#444444", "#555555", "#666666", "#777777",
  "#888888", "#999999", "#AAAAAA", "#BBBBBB", "#CCCCCC", "#DDDDDD", "#EEEEEE", "#FFFFFF",
];
/** The nearest of the back's 16 greys: the mockbar quantizes, so choose the rung on purpose. */
const grey = (k) => G16[Math.max(0, Math.min(15, Math.round(k * 15)))];

/** A black rectangle, so nothing behind it shows. Rows outside the display are clipped by the rasterizer. */
const R = (x, y, w, h, colour, z = 1) => ({
  id: `r${x}_${y}_${w}_${h}`,
  type: "rectangle",
  x,
  y,
  width: w,
  height: h,
  fill: "solid",
  fill_colors: [colour],
  border_width: 0,
  z_index: z,
});

/** A rectangle drawn as a 1 px frame of `colour` with a black inside: a cell in a panel. */
const frame = (x, y, w, h, colour, z = 1) => ({
  id: `f${x}_${y}_${w}_${h}`,
  type: "rectangle",
  x,
  y,
  width: w,
  height: h,
  fill: "solid",
  fill_colors: ["#00000000", colour],
  border_width: 1,
  z_index: z,
});

const T = (text, x, y, font, colour, align = "top_left", z = 3) => ({
  id: `t${x}_${y}_${text.length}`,
  type: "text",
  text,
  font,
  color: colour,
  x,
  y,
  align,
  z_index: z,
});

/** Type with a drop shadow one row under it: the light comes from above, so the shadow sits low and right. */
function shadowText(out, text, x, y, font, colour, align = "top_left", shadow = "#333333") {
  out.push(T(text, x + 1, y + 1, font, shadow, align, 2));
  out.push(T(text, x, y, font, colour, align, 3));
}

/** The week's chart as bars in a box: loss solid, rain a hollow frame, both standing on `bottom`. */
function chart(out, rows, { x0, bottom, colW, maxH, tone }) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const x = x0 + i * colW;
    const h = Math.max(1, Math.min(maxH, Math.round((row.loss / 8) * maxH)));
    out.push(R(x, bottom - h + 1, 7, h, tone));
    if (row.rain > 0) {
      const rh = Math.max(1, Math.min(maxH, Math.round((row.rain / 8) * maxH)));
      out.push(frame(x + 8, bottom - rh + 1, 7, rh, tone));
    }
    out.push(T(row.label, x, bottom + 3, "small", row.today ? "#EEEEEE" : "#777777"));
  }
}

/** Direction A's back: one big sunken panel, the week inside it, the verdict in a lit bar along the bottom. */
function backShelf(v, what) {
  const out = [];
  out.push(R(0, 0, BW, BH, "#000000", 0));
  // The panel: a 1 px frame, lit along its top and left edge, shaded along the bottom and right.
  out.push(R(4, 4, 148, 60, "#0A0A0A", 1));
  out.push(R(5, 5, 146, 1, "#333333", 2));
  out.push(R(5, 5, 1, 58, "#2A2A2A", 2));
  out.push(R(5, 62, 146, 1, "#000000", 2));
  out.push(R(150, 5, 1, 58, "#000000", 2));

  shadowText(out, "THIRSTY", 9, 8, "small", "#BBBBBB");
  shadowText(out, "WATER TONIGHT", 146, 8, "small", "#FFFFFF", "top_right");
  out.push(R(9, 17, 136, 1, "#222222", 2));
  chart(out, v.rows, { x0: 12, bottom: 48, colW: 19, maxH: 24, tone: "#CCCCCC" });

  // Footer bar: a lit shelf under the verdict, the light falling off to the right.
  out.push(R(4, 66, 148, 12, "#111111", 1));
  out.push(R(4, 66, 148, 1, "#444444", 2));
  shadowText(out, "WATER TONIGHT", 9, 69, "large", "#FFFFFF");
  shadowText(out, what, 146, 71, "small", "#888888", "top_right");
  return out;
}

/** Direction B's back: the greys as material. A dark plate, bars on a lit baseline with their own shadows, a
 *  white verdict block reversed out of the bottom. */
function backPlate(v, what) {
  const out = [];
  out.push(R(0, 0, BW, BH, "#000000", 0));
  out.push(R(2, 2, 144, 52, "#1C1C1C", 1));
  out.push(R(2, 2, 144, 1, "#3A3A3A", 2));
  out.push(R(2, 53, 144, 1, "#000000", 2));

  shadowText(out, "THIRSTY / " + what, 6, 5, "small", "#DDDDDD");
  shadowText(out, verdictText(v), 142, 5, "small", "#888888", "top_right");

  // Bars hang from a lit shelf, and each has a shadow 1 px right of it: the depth is in the doubling.
  for (let i = 0; i < v.rows.length; i++) {
    const row = v.rows[i];
    const x = 14 + i * 18;
    const h = Math.max(2, Math.min(26, Math.round((row.loss / 8) * 26)));
    out.push(R(x + 1, 48 - h + 1, 8, h, "#202020", 1));
    out.push(R(x, 48 - h + 1, 8, h, row.today ? "#F0F0F0" : "#9A9A9A", 2));
    if (row.rain > 0) {
      const rh = Math.max(2, Math.min(26, Math.round((row.rain / 8) * 26)));
      out.push(frame(x + 9, 48 - rh + 1, 6, rh, "#6E6E6E"));
    }
    out.push(T(row.label, x + 1, 51, "small", row.today ? "#FFFFFF" : "#666666"));
  }
  out.push(R(2, 55, 144, 1, "#4A4A4A", 1));

  // The verdict: white plate, black type, the only reverse-out on the screen.
  out.push(R(2, 60, 144, 16, "#EDEDED", 1));
  out.push(R(2, 60, 144, 1, "#FFFFFF", 2));
  out.push(R(2, 75, 144, 1, "#999999", 2));
  out.push(T("WATER TONIGHT", 8, 62, "large", "#000000", "top_left", 3));
  out.push(T("POTS", 140, 66, "small", "#444444", "top_right", 3));
  return out;
}

/** Direction C's back: the bird's eye. The week is a filled area under a bright horizon, the sky a grey ramp above
 *  it, and the water line drawn across at the soil's level, so the chart reads as a tank seen from the side. */
function backTank(v, what) {
  const out = [];
  out.push(R(0, 0, BW, BH, "#000000", 0));

  // The sky: a ramp from #1A1A1A at the top to black at the horizon.
  const sky = ["#121212", "#151515", "#191919", "#1D1D1D", "#212121"];
  for (let i = 0; i < 5; i++) out.push(R(0, 10 + i * 7, 148, 7, sky[i], 1));

  shadowText(out, "THIRSTY", 5, 3, "small", "#CCCCCC");
  shadowText(out, "WATER TONIGHT", 143, 3, "small", "#FFFFFF", "top_right");

  // The horizon: the brightest line on the back, with a soft shadow under it.
  out.push(R(0, 46, 148, 1, "#FFFFFF", 3));
  out.push(R(0, 47, 148, 1, "#333333", 3));

  // The week as an area: each day a column, filled to its loss height, then a bright top edge.
  for (let i = 0; i < v.rows.length; i++) {
    const row = v.rows[i];
    const x = 4 + i * 20;
    const h = Math.max(2, Math.min(28, Math.round((row.loss / 8) * 28)));
    for (let k = 0; k < h; k++) {
      const t = k / Math.max(1, h - 1);
      out.push(R(x, 45 - k, 16, 1, grey(0.22 + 0.5 * (1 - t))));
    }
    out.push(R(x, 45 - h, 16, 1, row.today ? "#FFFFFF" : "#AAAAAA", 3));
    if (row.rain > 0) {
      const rh = Math.max(2, Math.min(24, Math.round((row.rain / 8) * 24)));
      out.push(frame(x, 45 - rh, 16, rh, "#555555", 3));
    }
    out.push(T(row.label, x, 50, "small", row.today ? "#FFFFFF" : "#666666"));
  }

  // The soil level: how much water is left, as a hollow band across the whole width, and the words beneath.
  const level = 45 - Math.round(Math.min(1, v.soil) * 28);
  for (let x = 0; x < 148; x += 4) out.push(R(x, level, 2, 1, "#3C3C3C", 4));
  shadowText(out, verdictText(v), 5, 58, "large", "#FFFFFF");
  shadowText(out, what, 143, 60, "small", "#888888", "top_right");
  shadowText(out, v.lastWatered === null ? "NEVER WATERED" : `LAST WATERED ${v.lastWateredText}`, 5, 70, "small", "#666666");
  return out;
}

// ---------- Run ----------

const state = () => {
  const days = [];
  const et0 = [7.4, 5.8, 8.2, 6.1, 4.4, 9.1, 6.6, 5.2, 7.9, 6.0];
  for (let i = 8; i >= -1; i--) days.push({ date: addDays(TODAY, -i), et0: et0[(8 - i) % et0.length], rain: i === 4 ? 3.2 : 0 });
  return view({
    now: NOW,
    offsetS: 0,
    days,
    waterings: [Date.parse(`${addDays(TODAY, -12)}T19:40:00Z`)],
    plant: PLANTS.pots,
    demo: false,
    lastOk: NOW,
  });
};

const V = state();
const WHAT = "POTS";

const DIRS = [
  { name: "A-lamp-on-a-shelf", front: frontLamp, back: backShelf },
  { name: "B-halo-pot", front: frontHalo, back: backPlate },
  { name: "C-waterline", front: frontWaterline, back: backTank },
];

fs.mkdirSync(OUT, { recursive: true });
const written = [];
for (const dir of DIRS) {
  const canvas = new Canvas();
  dir.front(canvas);
  const frontEls = [{ id: "bg", type: "xpmbitmap", x: 0, y: 0, z_index: 0, data: canvas.xpm() }];
  const front = path.join(OUT, `${dir.name}-front.png`);
  fs.writeFileSync(front, renderDisplayToPng("front", frontEls, { scale: 10, appDir: ROOT, now: NOW }));
  written.push(`${path.relative(ROOT, front)}  lit=${canvas.lit()}`);

  const backEls = dir.back(V, WHAT).map((el) => ({ ...el, display: "back" }));
  const back = path.join(OUT, `${dir.name}-back.png`);
  fs.writeFileSync(back, renderDisplayToPng("back", backEls, { scale: 4, appDir: ROOT, now: NOW }));
  written.push(path.relative(ROOT, back));
}

console.log(written.join("\n"));

// DUMP=1 node tools/directions.mjs prints each front as ASCII, for checking a shape without opening the PNGs.
if (process.env.DUMP) {
  const canvas = new Canvas();
  frontLamp(canvas);
  for (let y = 0; y < 16; y++) {
    let row = String(y).padStart(2) + " ";
    for (let x = 0; x < 72; x++) row += canvas.get(x, y) ? "#" : ".";
    console.log(row);
  }
}

