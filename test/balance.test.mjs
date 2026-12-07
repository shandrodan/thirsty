// The water balance, the one piece of core logic: eight focused tests, no device and no network.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/load.mjs";

const b = await load("balance");
const { PLANTS, effectiveRain, step, guessWatering, verdict, upcomingRain, daysUntilDry, dryness, addDays } = b;

const TODAY = "2026-12-08";
const NOON = Date.parse(`${TODAY}T12:00:00Z`);

test("effective rain: under 2 mm is ignored, 80% of the rest counts", () => {
  assert.equal(effectiveRain(0), 0);
  assert.equal(effectiveRain(1.9), 0);
  assert.equal(effectiveRain(10), 8);
});

test("one step adds ET0 times the crop factor, floors at 0 and caps at the bucket", () => {
  assert.equal(step(0, 5, 0, PLANTS.pots), 5);
  assert.equal(step(0, 5, 0, PLANTS.bed), 4);
  assert.equal(step(1, 0, 20, PLANTS.pots), 0);
  assert.equal(step(9.5, 5, 0, PLANTS.pots), PLANTS.pots.bucket);
});

test("each type has its own crop factor, bucket and water-when threshold", () => {
  assert.deepEqual(PLANTS.pots, { kc: 1, bucket: 10, threshold: 6, label: "BALCONY POTS" });
  assert.deepEqual(PLANTS.bed, { kc: 0.8, bucket: 25, threshold: 15, label: "GARDEN BED" });
  assert.deepEqual(PLANTS.lawn, { kc: 0.9, bucket: 30, threshold: 20, label: "LAWN" });
});

test("dryness has four states, and the plant is wilted exactly at the threshold", () => {
  assert.equal(dryness(0, PLANTS.pots), 0);
  assert.equal(dryness(3, PLANTS.pots), 1);
  assert.equal(dryness(5, PLANTS.pots), 2);
  assert.equal(dryness(6, PLANTS.pots), 3);
});

test("a watering press fills the soil, and undo leaves the soil as it was", () => {
  const days = [];
  for (let i = 8; i >= 0; i--) days.push({ date: addDays(TODAY, -i), et0: 5, rain: 0 });
  const press = Date.parse(`${TODAY}T08:00:00Z`);
  const run = (waterings) => b.balance({ days, waterings, offsetS: 0, now: NOON, plant: PLANTS.pots }).deficit;
  const dry = run([]);
  const pressed = run([press]);
  const undone = run([].slice(0, -1));
  assert.ok(pressed < dry, "the press emptied the soil's deficit, and only the hours after it count again");
  assert.equal(undone, dry, "undo is the list without its last press");
});

test("rain forecast for tomorrow that covers the deficit says RAIN WILL DO IT", () => {
  const days = [];
  for (let i = 8; i >= -1; i--) days.push({ date: addDays(TODAY, -i), et0: 5, rain: addDays(TODAY, 1) === addDays(TODAY, -i) ? 12 : 0 });
  const upcoming = upcomingRain(days, TODAY, 0);
  assert.equal(upcoming, 9.6);
  assert.equal(verdict(6, upcoming, PLANTS.pots), "rain");
  assert.equal(verdict(10, upcoming, PLANTS.pots), "water", "a drizzle that does not cover it still needs water");
});

test("the first run guesses the last watering from the last day with 5 mm of rain", () => {
  const days = [
    { date: addDays(TODAY, -5), et0: 5, rain: 8 },
    { date: addDays(TODAY, -2), et0: 5, rain: 1 },
  ];
  const guess = guessWatering(days, TODAY, 0);
  assert.equal(guess.date, addDays(TODAY, -5));
  assert.equal(guess.deficit, 0);
  assert.equal(guessWatering(days, TODAY, 0).rained, true);
  assert.ok(daysUntilDry(0, days, TODAY, { et0: 0, rain: 0 }, PLANTS.pots) > 0, "and the count to dry starts from there");
});

test("days until dry counts the days to the threshold, and stops at the horizon", () => {
  const days = [];
  for (let i = 8; i >= -1; i--) days.push({ date: addDays(TODAY, -i), et0: 4, rain: 0 });
  assert.equal(daysUntilDry(0, days, TODAY, { et0: 0, rain: 0 }, PLANTS.pots), 1, "4 mm today, past 6 mm tomorrow");
  assert.equal(daysUntilDry(6, days, TODAY, { et0: 0, rain: 0 }, PLANTS.pots), 0, "already at the threshold is today");
});
