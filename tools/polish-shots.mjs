#!/usr/bin/env node
// The after-pictures for the polish pass, at 10x front and 4x back, in screenshots/polish/.
//
//   node tools/polish-shots.mjs
//
// Same drawing code the bar runs (src/screen.ts, src/back.ts) through mockbar's rasterizer, so these are the pixels.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderDisplayToPng } from "../../../tools/mockbar/rasterizer.mjs";
import { PLANTS, addDays } from "../src/balance.ts";
import { Canvas } from "../src/art.ts";
import { drawFront } from "../src/screen.ts";
import { backScreen } from "../src/back.ts";
import { view } from "../src/view.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "screenshots", "polish");
const TODAY = "2026-12-08";
const NOW = Date.parse(`${TODAY}T19:40:00Z`);

function state({ et0 = 6, rain = 0, rainIn = 1, wateredDaysAgo = 0, plant = PLANTS.pots, demo = false, lastOk = NOW } = {}) {
  const days = [];
  for (let i = 8; i >= -1; i--) days.push({ date: addDays(TODAY, -i), et0, rain: i === -rainIn ? rain : 0 });
  const presses = wateredDaysAgo === null ? [] : [Date.parse(`${addDays(TODAY, -wateredDaysAgo)}T19:40:00Z`)];
  return view({ now: NOW, offsetS: 0, days, waterings: presses, plant, demo, lastOk });
}

const front = (v, drops = null, tick = 0) => {
  const canvas = new Canvas();
  drawFront(canvas, { view: v, drops, tick });
  return renderDisplayToPng("front", [{ id: "bg", type: "xpmbitmap", x: 0, y: 0, z_index: 0, data: canvas.xpm() }], {
    scale: 10,
    appDir: ROOT,
    now: NOW,
  });
};

const back = (v, what) =>
  renderDisplayToPng("back", backScreen({ view: v, selected: null, what }).map((el) => ({ ...el, display: "back" })), {
    scale: 4,
    appDir: ROOT,
    now: NOW,
  });

fs.mkdirSync(OUT, { recursive: true });
const written = [];
const put = (name, png) => {
  const file = path.join(OUT, name);
  fs.writeFileSync(file, png);
  written.push(path.relative(ROOT, file));
};

const wilted = state({ wateredDaysAgo: 12 });
put("01-water-tonight-front.png", front(wilted));
put("02-water-tonight-back.png", back(wilted, "POTS"));
put("03-press-drop-0.png", front(wilted, 0));
put("04-press-drop-2.png", front(wilted, 2));
put("05-press-drop-4.png", front(wilted, 4));
put("06-rain-will-do-it-front.png", front(state({ wateredDaysAgo: 12, rain: 14, rainIn: 1 })));
put("07-ok-three-days-front.png", front(state({ wateredDaysAgo: 0 })));
put("08-loading-front.png", front(null));

console.log(written.join("\n"));
