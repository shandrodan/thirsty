#!/usr/bin/env node
// Draws the app's two icons from a pixel grid and writes them as PNG, with no dependency but zlib.
//
//   node tools/make-icons.mjs          writes src/appmeta/icon_front_8x8.png and icon_back_11x11.png
//
// The front is a potted sprout in terracotta and green, three tones each, lit from the top-right.
// The back is the same plant in one grey, filled solid. Both have a fully transparent background.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const META = path.join(ROOT, "src", "appmeta");

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  let c = 0xffffffff;
  for (const b of Buffer.concat([Buffer.from(type, "ascii"), data])) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([head, Buffer.from(type, "ascii"), data, tail]);
}

/** PNG colour type 6: 8 bits per channel, RGBA, every row filter 0, so each pixel is written as it stands. */
function png(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (width * 4 + 1);
    raw[at] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixels[y][x];
      const p = at + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const CLEAR = [0, 0, 0, 0];
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];

// Front, 8x8. Pot: P mid terracotta, H highlight (top and right), S shadow (left and bottom).
// Leaves: L leaf, l leaf highlight (top-right), t stem.
const FRONT = { P: "#C26E3A", H: "#E4996A", S: "#8A4A22", L: "#46C24B", l: "#7DE37E", t: "#2E8B33" };

// prettier-ignore
const FRONT_ROWS = [
  "..L.ll..",
  "..Ltll..",
  "...t....",
  ".PPPPPH.",
  ".SPPPPH.",
  "..SPPHH.",
  "..SPPHH.",
  "...SHH..",
];

// Back, 11x11: the same plant, one grey, solid.
const BACK = { G: "#888888" };

// prettier-ignore
const BACK_ROWS = [
  "...G...G...",
  "..GG...GG..",
  ".....G.....",
  "..GGGGGGG..",
  "..GGGGGGG..",
  "...GGGGG...",
  "...GGGGG...",
  "...GGGGG...",
  "...GGGGG...",
  "....GGG....",
  "...........",
];

const paint = (rows, colours) => rows.map((row) => [...row].map((c) => (c === "." ? CLEAR : rgb(colours[c]))));

function write(name, width, height, pixels) {
  const out = path.join(META, name);
  fs.writeFileSync(out, png(width, height, pixels));
  console.log(`${path.relative(ROOT, out)} ${width}x${height}`);
}

write("icon_front_8x8.png", 8, 8, paint(FRONT_ROWS, FRONT));
write("icon_back_11x11.png", 11, 11, paint(BACK_ROWS, BACK));
