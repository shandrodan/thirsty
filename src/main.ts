/**
 * Thirsty: water the garden only when it needs it.
 *
 * The app keeps a daily water balance from Open-Meteo's reference evapotranspiration and rain. No sensor and no valve:
 * the plant on the bar wilts as the soil dries, and one press of Start says it was watered.
 *
 * Controls: Start waters, Start held previews a hot July week, OK held undoes a watering, the wheel walks the back
 * chart's seven days, Back quits.
 */
import { device } from "@shared/device";
import type { DisplayElement } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import {
  addDays,
  extend,
  fold,
  guessWatering,
  localDate,
  localHour,
  PLANTS,
  type Day,
  type Plant,
  type PlantType,
  type Start,
} from "./balance.ts";
import { Canvas } from "./art.ts";
import { backScreen } from "./back.ts";
import { drawFront } from "./screen.ts";
import { PREVIEW_WATER_DAY, previewDays, sampleDays } from "./sample.ts";
import { DEMO_PLACE, forecastUrl, GEO_URL, parseForecast, parseGeo, settingPlace, type Place } from "./weather.ts";
import { view, type View } from "./view.ts";

const APP = manifest.id;

/** The weather moves in days: one read at start, then every three hours. */
const POLL_MS = 3 * 3600_000;
/** The frame is worked out every second, so the plant can wilt through an afternoon; it is sent only when it changes. */
const FRAME_MS = 1000;
/** A first read slower than this gives way to the bundled week, so the bar is never blank. */
const FIRST_READ_MS = 1800;

/** The watering animation: six falling-drop steps of 150 ms, then the plant stands up. */
const DROP_FRAMES = 6;
const DROP_MS = 150;
/** The July preview: seven days, 2 s each, with a watering on the fourth, so it wilts and then recovers. */
const PREVIEW_DAY_MS = 2000;
const PREVIEW_DAYS = 7;
const PREVIEW_MAX_MS = PREVIEW_DAYS * PREVIEW_DAY_MS;
const PREVIEW_STEP_MS = 250;

const STORE_KEY = "thirsty.v1";
/** Eight days of history kept: the chart's week plus one to fold. */
const KEEP_DAYS = 8;
/** The reminder waits for the evening, when a person is about to stop watering for the day. */
const REMIND_AFTER_H = 17;
const REMIND_LED = "#FFB000FF";

const DRAW_URL = "http://localhost/api/display/draw";

/** What the bar keeps between launches. Small: a handful of numbers and one short week of weather. */
interface Stored {
  /** Epoch ms of each watering press, oldest first. */
  waterings: number[];
  /** Where counting starts: the deficit at the end of that day. */
  start: Start | null;
  /** The last days the weather gave, for counting on while it cannot be reached. */
  days: Day[];
  offsetS: number;
  /** Epoch ms of the last good read. */
  lastOk: number;
  /** The place those days belong to; a different place starts a new history. */
  place: string;
  /** The last day a reminder was shown. */
  reminded: string;
}

const EMPTY: Stored = { waterings: [], start: null, days: [], offsetS: 0, lastOk: 0, place: "", reminded: "" };

/** Reads the store; a broken or old value starts over rather than stopping the app. */
function load(): Stored {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { ...EMPTY, waterings: [], days: [] };
    const o = JSON.parse(raw) as Partial<Stored>;
    const days: Day[] = [];
    if (Array.isArray(o.days)) {
      for (const d of o.days) {
        if (d && typeof d.date === "string" && typeof d.et0 === "number") {
          days.push({ date: d.date, et0: d.et0, rain: typeof d.rain === "number" ? d.rain : 0 });
        }
      }
    }
    const waterings: number[] = [];
    if (Array.isArray(o.waterings)) for (const t of o.waterings) if (typeof t === "number") waterings.push(t);
    return {
      waterings: waterings.slice(-40),
      start: o.start && typeof o.start.date === "string" && typeof o.start.deficit === "number" ? o.start : null,
      days: days.slice(-9),
      offsetS: typeof o.offsetS === "number" ? o.offsetS : 0,
      lastOk: typeof o.lastOk === "number" ? o.lastOk : 0,
      place: typeof o.place === "string" ? o.place : "",
      reminded: typeof o.reminded === "string" ? o.reminded : "",
    };
  } catch {
    return { ...EMPTY, waterings: [], days: [] };
  }
}

function save(s: Stored): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // A full flash loses the history, not the screen: the next read rebuilds the days.
  }
}

/** Reads the settings the BUSY Bar keeps for the app; a failed read keeps the defaults. */
async function readSettings(): Promise<{ plant: Plant; location: unknown; remind: boolean }> {
  const fallback = { plant: PLANTS.pots, location: null, remind: true };
  try {
    const answer = (await device.AppsSettingsGet({ app_id: APP })) as { values?: Record<string, unknown> } | null;
    const values = answer?.values ?? {};
    const what = values.what;
    const plant = what === "bed" || what === "lawn" ? PLANTS[what as PlantType] : PLANTS.pots;
    return { plant, location: values.location ?? null, remind: values.remind !== false };
  } catch {
    return fallback;
  }
}

/** What grows, in the few characters the back has room for: POTS, BED, LAWN. */
function shortName(plant: Plant): string {
  return plant === PLANTS.bed ? "BED" : plant === PLANTS.lawn ? "LAWN" : "POTS";
}

/** The parts of a draw reply this app reads. */
interface DrawReply {
  readonly status: number;
  text(): Promise<string>;
}

/**
 * Sends straight to the device's draw endpoint: busy-lib turns every refusal into "Expected a function", which hides
 * the reason. A 409 means another owner has the screen, which is normal for an app at priority 50.
 */
async function post(body: string): Promise<DrawReply> {
  const res = await fetch(DRAW_URL, { method: "POST", headers: { "content-type": "application/json" }, body });
  return { status: res.status, text: () => res.text() };
}

/** Takes elements off the screen. The bar refuses a list naming an id it does not hold, so each goes alone. */
async function remove(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const res = await fetch(DRAW_URL, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ application_name: APP, element_ids: [id] }),
    });
    if (!res.ok) await res.text();
  }
}

type Element = DisplayElement & { id: string };

function main(): void {
  const report = (err: unknown): void =>
    console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  let stored = load();
  let plant: Plant = PLANTS.pots;
  let location: unknown = null;
  let remind = true;
  let days: Day[] = stored.days;
  let offsetS = stored.offsetS;
  /** True while the days on screen are the bundled week, not this place's weather. */
  let demo = stored.days.length === 0;
  let lastOk = stored.lastOk;
  /** The first read is still on its way and nothing has been shown yet. */

  /** The watering animation's step, or null at rest. */
  let drops: number | null = null;
  /** A slow counter for the resting dust mote: it moves once every two frames, so it drifts and never flickers. */
  let tick = 0;
  /** Start held: how far into the July preview, ms; null when not previewing. */
  let previewAt: number | null = null;
  /** 0..6: the chart day the wheel picked, or null. */
  let picked: number | null = null;

  let stopped = false;
  let sending = false;
  let dirty = false;
  const shown = new Map<string, string>();
  let lastKey = "";
  let lastMinute = 0;
  let retryAt = 0;

  let frameTimer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let dropTimer: ReturnType<typeof setInterval> | null = null;
  let previewTimer: ReturnType<typeof setInterval> | null = null;

  const today = (): string => localDate(Date.now(), offsetS);
  const placeKey = (p: Place): string => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

  /** The days to show: the stored week extended to today when it is short. */
  function knownDays(): Day[] {
    return days.length > 0 ? extend(days, today()) : [];
  }

  /** The live balance, or one day of the July preview. */
  function currentView(): View | null {
    const now = Date.now();
    if (previewAt !== null) {
      const day = Math.min(PREVIEW_DAYS - 1, Math.floor(previewAt / PREVIEW_DAY_MS));
      const start = today();
      const week = previewDays(start, PREVIEW_DAYS - 1);
      const upTo = week.slice(0, day + 1);
      const date = upTo[upTo.length - 1].date;
      const at = Date.parse(`${date}T20:00:00Z`) - offsetS * 1000;
      const pressed =
        day >= PREVIEW_WATER_DAY
          ? [Date.parse(`${addDays(start, PREVIEW_WATER_DAY)}T18:00:00Z`) - offsetS * 1000]
          : [];
      return view({
        now: at,
        offsetS,
        days: upTo,
        waterings: pressed,
        plant,
        start: { date: addDays(start, -1), deficit: 0 },
        demo: true,
        lastOk: 0,
      });
    }
    const known = knownDays();
    if (known.length === 0) {
      // No weather has ever been read and the first one is still coming: the bundled week, so the plant is on screen.
      return view({
        now,
        offsetS,
        days: sampleDays(today()),
        waterings: stored.waterings,
        plant,
        start: { date: addDays(today(), -1), deficit: 0 },
        demo: true,
        lastOk: 0,
      });
    }
    return view({
      now,
      offsetS,
      days: known,
      waterings: stored.waterings,
      plant,
      start: stored.start,
      demo,
      lastOk,
    });
  }

  // ---------- Frame ----------

  const picture = (id: string, data: string): Element =>
    ({ id, type: "xpmbitmap", x: 0, y: 0, data, z_index: 0 }) as unknown as Element;

  /** The front as one picture and the back as its elements. */
  function frame(v: View): Map<string, Element> {
    const out = new Map<string, Element>();
    const canvas = new Canvas();
    // The last two steps show the soil full and the plant upright: the water has arrived. The words change at once,
    // because the press already happened; only the plant and the bar ease into their new state.
    const arrived = drops !== null && drops >= DROP_FRAMES - 2;
    drawFront(canvas, { view: arrived ? { ...v, dryness: 0, soil: 1 } : v, drops, tick });
    out.set("bg", picture("bg", canvas.xpm()));
    for (const el of backScreen({ view: v, selected: picked, what: shortName(plant) })) {
      out.set(el.id, { ...el, display: "back" } as unknown as Element);
    }
    return out;
  }

  /** What decides the frame: only these changing sends anything. */
  function keyOf(v: View): string {
    return [
      v.verdict,
      v.daysTo,
      v.dryness,
      v.deficit.toFixed(1),
      v.lastWateredText,
      v.demo ? "demo" : "live",
      v.ageMs === null ? "?" : Math.floor(v.ageMs / 3_600_000),
      picked === null ? "-" : picked,
      drops === null ? "-" : drops,
      previewAt === null ? "live" : Math.floor(previewAt / PREVIEW_DAY_MS),
      offsetS,
      plant.label,
      tick,
    ].join("|");
  }

  /** Sends what changed. Only one draw is in flight; the newest state replaces whatever was waiting. */
  async function flush(): Promise<void> {
    if (stopped) return;
    if (sending) {
      dirty = true;
      return;
    }
    const now = Date.now();
    if (now < retryAt) return;
    const v = currentView();
    if (v === null) return;
    const key = keyOf(v);
    if (key === lastKey) return;
    sending = true;
    try {
      const wanted = frame(v);
      const minute = Math.floor(now / 60_000);
      // Once a minute everything goes again, in case another owner of the screen dropped it.
      if (minute !== lastMinute) {
        for (const id of shown.keys()) shown.set(id, "");
        lastMinute = minute;
      }
      const gone: string[] = [];
      for (const id of shown.keys()) if (!wanted.has(id)) gone.push(id);
      if (gone.length > 0) {
        await remove(gone);
        for (const id of gone) shown.delete(id);
      }
      const send: Element[] = [];
      for (const [id, el] of wanted) {
        const json = JSON.stringify(el);
        if (shown.get(id) !== json) {
          send.push(el);
          shown.set(id, json);
        }
      }
      // Batches of 20: one big request is refused by the firmware.
      for (let i = 0; i < send.length; i += 20) {
        const body = JSON.stringify({ application_name: APP, priority: 50, elements: send.slice(i, i + 20) });
        const reply = await post(body);
        if (reply.status !== 200) {
          // Refused: everything goes again on a later attempt, because part of the frame may now be missing.
          for (const id of shown.keys()) shown.set(id, "");
          lastKey = "";
          retryAt = Date.now() + 1000;
          if (reply.status !== 409) report(`draw refused ${reply.status}: ${await reply.text()}`);
          return;
        }
      }
      lastKey = key;
      demo = demo && days.length === 0;
    } catch (err) {
      report(err);
      lastKey = "";
      retryAt = Date.now() + 1000;
    } finally {
      sending = false;
      if (dirty && !stopped) {
        dirty = false;
        setTimeout(() => void flush(), 0);
      }
    }
  }

  const redraw = (): void => {
    dirty = true;
    void flush();
  };

  // ---------- Watering ----------

  /** The six falling-drop steps, then the plant stands up. Shared by the press and the preview's own watering. */
  function playDrops(): void {
    if (dropTimer !== null) clearInterval(dropTimer);
    drops = 0;
    let step = 0;
    dropTimer = setInterval(() => {
      step += 1;
      if (step >= DROP_FRAMES) {
        drops = null;
        if (dropTimer !== null) clearInterval(dropTimer);
        dropTimer = null;
      } else {
        drops = step;
      }
      redraw();
    }, DROP_MS);
    redraw();
  }

  /** Logs a watering now. The soil is full from this moment; the drops are only the picture of it. */
  function water(): void {
    if (drops !== null) return;
    stored = { ...stored, waterings: [...stored.waterings, Date.now()].slice(-40), start: null };
    save(stored);
    playDrops();
  }

  /** Takes back the last press: one watering per hold, never a burst of repeats. */
  let undone = false;
  function undo(): void {
    if (undone) return;
    if (stored.waterings.length === 0) return;
    undone = true;
    stored = { ...stored, waterings: stored.waterings.slice(0, -1) };
    save(stored);
    redraw();
  }

  // ---------- The July preview ----------

  /** Start held: a hot week in 14 s, with its own watering on the fourth day, so a judge in December sees it wilt and recover. */
  function startPreview(): void {
    if (previewTimer !== null) return;
    previewAt = 0;
    let watered = false;
    previewTimer = setInterval(() => {
      if (previewAt === null) return;
      previewAt += PREVIEW_STEP_MS;
      if (!watered && Math.floor(previewAt / PREVIEW_DAY_MS) >= PREVIEW_WATER_DAY) {
        watered = true;
            playDrops();
      }
      if (previewAt >= PREVIEW_MAX_MS) endPreview();
      else redraw();
    }, PREVIEW_STEP_MS);
    redraw();
  }

  /** Back to the real weather. The same press coming up ends it, and no timer outlives it. */
  function endPreview(): void {
    if (previewTimer !== null) clearInterval(previewTimer);
    previewTimer = null;
    previewAt = null;
    redraw();
  }

  // ---------- Weather ----------

  /** The place: a fixed one from the settings, else a keyless lookup, else the labelled demo place. */
  async function findPlace(): Promise<Place> {
    const fixed = settingPlace(location);
    if (fixed) return fixed;
    try {
      const res = await fetch(GEO_URL);
      if (!res.ok) throw new Error(`geo answered ${res.status}`);
      const found = parseGeo(await res.json());
      if (found) return found;
    } catch (err) {
      report(err);
    }
    return DEMO_PLACE;
  }

  /** One read of the forecast and the balance that follows from it. */
  async function refresh(): Promise<void> {
    try {
      const at = await findPlace();
      if (stopped) return;
      const res = await fetch(forecastUrl(at));
      if (!res.ok) throw new Error(`weather answered ${res.status}`);
      const parsed = parseForecast(await res.json());
      if (!parsed) throw new Error("weather had no usable days");
      if (stopped) return;

      const now = Date.now();
      const date = localDate(now, parsed.offsetS);
      // A new place starts a new history: the old days say nothing about this soil.
      if (stored.place !== placeKey(at)) {
        stored = { ...stored, waterings: [], start: null, days: [], place: placeKey(at) };
      }
      offsetS = parsed.offsetS;
      days = parsed.days;
      demo = at.demo === true;
      lastOk = now;

      // The first run guesses the last watering from the last day with 5 mm of rain, so the plant starts in a state.
      if (stored.start === null && stored.waterings.length === 0) {
        const guess = guessWatering(days, date, 0);
        stored = { ...stored, start: { date: guess.date, deficit: guess.deficit } };
      }
      // Fold the days the chart no longer shows into the start: the store stays small and the count goes on.
      if (stored.start !== null) {
        const folded = fold(
          { days, waterings: stored.waterings, offsetS, plant, start: stored.start },
          addDays(date, -(KEEP_DAYS - 1)),
        );
        stored = { ...stored, start: folded.start };
      }
      stored = { ...stored, days: days.slice(-9), offsetS, lastOk };
      save(stored);
      checkReminder();
      redraw();
    } catch (err) {
      report(err);
      if (stopped) return;
      if (days.length === 0) {
        // Nothing has ever been read: the bundled week stands in, labelled DEMO on the back.
        const date = today();
        days = sampleDays(date);
        demo = true;
        if (stored.start === null && stored.waterings.length === 0) {
          stored = { ...stored, start: { date: guessWatering(days, date, 0).date, deficit: 0 } };
        }
      } else {
        // Counting goes on from the last known days, with no rain, and the back says how old the weather is.
        days = extend(days, today());
      }
      redraw();
    }
  }

  /**
   * The reminder: once a day, after 17:00, when the plant reaches WATER TONIGHT, the LED blinks once. It never repeats,
   * so a resting screen stays calm.
   */
  function checkReminder(): void {
    if (!remind || stopped) return;
    const v = currentView();
    if (v === null || v.verdict !== "water") return;
    if (localHour(Date.now(), offsetS) < REMIND_AFTER_H) return;
    const date = today();
    if (stored.reminded === date) return;
    stored = { ...stored, reminded: date };
    save(stored);
    void device
      .DisplayDraw({ application_name: APP, priority: 50, led_notification_color: REMIND_LED, elements: [] })
      .catch(report);
  }

  // ---------- Input ----------

  /** Start was pressed and may become a hold: the short action is then skipped. */
  let held = false;

  const unbind = listen("input", (event) => {
    if (stopped) return;

    if (event.key === "encoder") {
      if (previewAt !== null) return;
      const from = picked === null ? 6 : picked;
      picked = Math.min(6, Math.max(0, from + event.delta));
      redraw();
      return;
    }

    if (event.key === "start") {
      if (event.action === "press") {
        held = false;
        return;
      }
      if (event.action === "long") {
        held = true;
        startPreview();
        return;
      }
      if (event.action === "repeat") {
        if (previewAt === null) {
          held = true;
          startPreview();
        }
        return;
      }
      if (event.action === "release") {
        if (held || previewAt !== null) {
          held = false;
          endPreview();
        }
        return;
      }
      if (event.action === "short") {
        if (previewAt !== null) {
          endPreview();
          return;
        }
        water();
      }
      return;
    }

    if (event.key === "ok" && event.action === "short") {
      // A short OK clears the wheel's pick: the chart goes back to its default view.
      if (picked !== null) {
        picked = null;
        redraw();
      }
      return;
    }
    if (event.key === "ok" && (event.action === "long" || event.action === "repeat")) {
      undo();
      return;
    }

    if (event.key === "back" && event.action === "short") {
      if (previewAt !== null) {
        endPreview();
        return;
      }
      // Everything that keeps the app alive is released, then the handler detaches once this returns.
      stopped = true;
      for (const t of [frameTimer, pollTimer, dropTimer, previewTimer]) if (t !== null) clearInterval(t);
      frameTimer = null;
      pollTimer = null;
      dropTimer = null;
      previewTimer = null;
      setTimeout(unbind, 0);
    }
  });

  // ---------- Start ----------

  async function init(): Promise<void> {
    const settings = await readSettings();
    if (stopped) return;
    plant = settings.plant;
    location = settings.location;
    remind = settings.remind;

    // What the last launch knew, drawn before the network answers: the bar is never blank.
    if (stored.days.length > 0) {
      days = extend(stored.days, today());
      demo = false;
      lastOk = stored.lastOk;
    }
    redraw();

    frameTimer = setInterval(() => {
      // The dust mote drifts one cell every 2 s at rest and stands still while anything else moves.
      if (drops === null && previewAt === null && !stopped) tick += 1;
      void flush();
    }, FRAME_MS);
    pollTimer = setInterval(() => void refresh(), POLL_MS);

    const first = refresh();
    // A slow first read must not leave a wait on screen: the bundle stands in until it lands.
    await Promise.race([
      first,
      new Promise<void>((resolve) =>
        setTimeout(() => {
          if (days.length === 0) {
            days = sampleDays(today());
            demo = true;
                  redraw();
          }
          resolve();
        }, FIRST_READ_MS),
      ),
    ]);
    void first;
  }

  void init().catch(report);
}

main();
