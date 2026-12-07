#!/usr/bin/env node
// Renders the front screen to PNG without the device: the design canvas for this app, in the terminal.
//
//   node tools/preview.mjs            writes screenshots/preview/front-<state>.png at 10x
//   node tools/preview.mjs --1x       writes screenshots/catalog/*.png at 1x (72 x 16, for the catalog)
//
// The pictures come from src/screen.ts, the same code the app draws with, so what the preview shows is what the bar
// shows. The XPM2 text goes through mockbar's own rasterizer, so the pixels are the bar's pixels and not a redrawing.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { renderDisplayToPng } from "../../../tools/mockbar/rasterizer.mjs";
import { PLANTS, addDays } from "../src/balance.ts";
import { Canvas } from "../src/art.ts";
import { drawFront } from "../src/screen.ts";
import { backScreen } from "../src/back.ts";
import { view } from "../src/view.ts";
import { sampleDays } from "../src/sample.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TODAY = "2026-12-08";
const NOW = Date.parse(`${TODAY}T19:40:00Z`);

/** A week of the place's weather, and the day after: how hot, and how much rain on `rainIn` days from today. */
function week(et0, rain = 0, rainIn = 1) {
  const out = [];
  for (let i = 8; i >= -1; i--) {
    const day = addDays(TODAY, -i);
    out.push({ date: day, et0, rain: i === -rainIn ? rain : 0 });
  }
  return out;
}

/** The view for a week with this many days since the last watering. */
function state({ et0 = 6, rain = 0, rainIn = 1, wateredDaysAgo = 0, plant = PLANTS.pots, demo = false, lastOk = NOW, waterings } = {}) {
  const days = week(et0, rain, rainIn);
  const presses = waterings ?? (wateredDaysAgo === null ? [] : [Date.parse(`${addDays(TODAY, -wateredDaysAgo)}T19:40:00Z`)]);
  return view({ now: NOW, offsetS: 0, days, waterings: presses, plant, demo, lastOk });
}

const SCENES = [
  { name: "01-water-tonight", what: "pots", view: state({ wateredDaysAgo: 12 }) },
  { name: "02-rain-will-do-it", what: "pots", view: state({ wateredDaysAgo: 12, rain: 14, rainIn: 1 }) },
  { name: "03-ok-three-days", what: "pots", view: state({ wateredDaysAgo: 0 }) },
  { name: "04-first-run-no-network", what: "pots", view: state({ wateredDaysAgo: 12, demo: true, lastOk: 0 }) },
  { name: "05-garden-bed", what: "bed", view: state({ wateredDaysAgo: 12, plant: PLANTS.bed }) },
  { name: "06-lawn", what: "lawn", view: state({ wateredDaysAgo: 12, plant: PLANTS.lawn }) },
  { name: "07-loading", what: "pots", view: null },
];

function frontElements(v, drops = null) {
  const canvas = new Canvas();
  drawFront(canvas, { view: v, drops });
  return [{ id: "bg", type: "xpmbitmap", x: 0, y: 0, z_index: 0, data: canvas.xpm() }];
}

function backElements(v, what) {
  return backScreen({ view: v, selected: null, what }).map((el) => ({ ...el, display: "back" }));
}

function write(file, png) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
  return path.relative(ROOT, file);
}

const one = process.argv.includes("--1x");
const out = one ? path.join(ROOT, "screenshots", "catalog") : path.join(ROOT, "screenshots", "preview");
const written = [];

for (const scene of SCENES) {
  const png = renderDisplayToPng("front", frontElements(scene.view), { scale: one ? 1 : 10, appDir: ROOT, now: NOW });
  written.push(write(path.join(out, `${scene.name}-front.png`), png));
  if (!one && scene.view) {
    const back = renderDisplayToPng("back", backElements(scene.view, scene.what.toUpperCase()), {
      scale: 4,
      appDir: ROOT,
      now: NOW,
    });
    written.push(write(path.join(out, `${scene.name}-back.png`), back));
  }
}

// The watering animation, frame by frame, as one storyboard.
if (!one) {
  for (let step = 0; step < 6; step++) {
    const v = state({ wateredDaysAgo: 12 });
    const png = renderDisplayToPng("front", frontElements(v, step), { scale: 10, appDir: ROOT, now: NOW });
    written.push(write(path.join(out, `08-watering-${step}-front.png`), png));
  }
}

void ts;
void sampleDays;
console.log(written.join("\n"));
