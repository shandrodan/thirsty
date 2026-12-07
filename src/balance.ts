/**
 * The water balance: how many millimetres have left the soil since it was last full. Pure: no clock, no device, no
 * network. Every function takes the time it needs, so the tests and the July preview drive the same model as the app.
 *
 *   deficit = deficit + ET0 x crop factor - effective rain      (floor 0, cap at the bucket)
 *
 * ET0 is the FAO-56 reference evapotranspiration. The per-type numbers are starting points, not agronomy.
 */

export type PlantType = "pots" | "bed" | "lawn";

export interface Plant {
  /** Crop factor: this planting's water use as a share of ET0. */
  readonly kc: number;
  /** Most the soil can lose, mm. */
  readonly bucket: number;
  /** Water when the deficit reaches this, mm. */
  readonly threshold: number;
  readonly label: string;
}

export const PLANTS: Record<PlantType, Plant> = {
  pots: { kc: 1.0, bucket: 10, threshold: 6, label: "BALCONY POTS" },
  bed: { kc: 0.8, bucket: 25, threshold: 15, label: "GARDEN BED" },
  lawn: { kc: 0.9, bucket: 30, threshold: 20, label: "LAWN" },
};

/** One local day of weather at the place, mm. */
export interface Day {
  readonly date: string; // YYYY-MM-DD
  readonly et0: number;
  readonly rain: number;
}

/** A day hour by hour: value `i` is the amount between i:00 and i+1:00. */
export interface Hours {
  readonly et0: readonly number[];
  readonly rain: readonly number[];
}

/** The deficit at the end of a day: where counting starts. */
export interface Start {
  readonly date: string;
  readonly deficit: number;
}

/** Rain under this in a day never reaches the roots. */
export const RAIN_IGNORED_MM = 2;
export const RAIN_COUNTS = 0.8;
/** First run: a day with this much rain is taken as the last watering. */
export const GUESS_RAIN_MM = 5;
/** "DRY IN" counts no further than this. */
export const MAX_DAYS_AHEAD = 14;

const DAY_MS = 86_400_000;

const round = (v: number): number => Math.round(v * 1000) / 1000;

export function effectiveRain(mm: number): number {
  return mm < RAIN_IGNORED_MM ? 0 : round(mm * RAIN_COUNTS);
}

/** One step of the balance. */
export function step(deficit: number, et0: number, rain: number, plant: Plant): number {
  const next = deficit + Math.max(0, et0) * plant.kc - effectiveRain(Math.max(0, rain));
  return round(Math.min(plant.bucket, Math.max(0, next)));
}

/** The date at the place, from its UTC offset. */
export function localDate(ms: number, offsetS: number): string {
  return new Date(ms + offsetS * 1000).toISOString().slice(0, 10);
}

/** Hours since local midnight, with the fraction. */
export function localHour(ms: number, offsetS: number): number {
  const t = (ms + offsetS * 1000) % DAY_MS;
  return (t < 0 ? t + DAY_MS : t) / 3_600_000;
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Share of a day's ET0 that has passed by `hour`, when there are no hourly values: nothing before 06:00, everything
 * by 20:00, fastest around 13:00.
 */
export function shapeShare(hour: number): number {
  const u = Math.min(1, Math.max(0, (hour - 6) / 14));
  return (1 - Math.cos(Math.PI * u)) / 2;
}

/** What had already happened on `day` by `hour`. */
export function elapsed(day: Day, hour: number, hours?: Hours): { et0: number; rain: number } {
  const h = Math.min(24, Math.max(0, hour));
  if (h >= 24) return { et0: day.et0, rain: day.rain };
  if (!hours) return { et0: day.et0 * shapeShare(h), rain: (day.rain * h) / 24 };
  const whole = Math.floor(h);
  const part = h - whole;
  let et0 = 0;
  let rain = 0;
  for (let i = 0; i < whole; i++) {
    et0 += hours.et0[i] || 0;
    rain += hours.rain[i] || 0;
  }
  return { et0: et0 + (hours.et0[whole] || 0) * part, rain: rain + (hours.rain[whole] || 0) * part };
}

/**
 * Mean daily ET0 of the seven days before `today`: the week the app assumes when it has no day of its own, including
 * the days after a read that failed. `today` itself is left out, because its own line is the forecast, not the week.
 */
export function meanEt0(days: readonly Day[], today: string): number {
  const weekFrom = addDays(today, -7);
  const known = days.filter((d) => d.date < today && d.date >= weekFrom).slice(-7);
  const use = known.length > 0 ? known : days.slice(-7);
  if (use.length === 0) return 0;
  return use.reduce((sum, d) => sum + d.et0, 0) / use.length;
}

/**
 * The days up to `last`, with any missing at the end filled in: the last known ET0 level and no rain. This is how the
 * app keeps counting while the weather can't be read.
 */
export function extend(days: readonly Day[], last: string): Day[] {
  const out = days.slice();
  if (out.length === 0) return out;
  const et0 = round(meanEt0(days, addDays(out[out.length - 1].date, 1)));
  // At most a year of filling: a clock set far ahead must not hang the app.
  for (let n = 0; n < 366 && out[out.length - 1].date < last; n++) {
    out.push({ date: addDays(out[out.length - 1].date, 1), et0, rain: 0 });
  }
  return out;
}

export interface BalanceInput {
  /** Sorted by date, oldest first. */
  readonly days: readonly Day[];
  readonly hourly?: Readonly<Record<string, Hours>>;
  /** Times of the watering presses, epoch ms. */
  readonly waterings: readonly number[];
  readonly offsetS: number;
  readonly now: number;
  readonly plant: Plant;
  readonly start?: Start | null;
}

export interface DayEnd {
  readonly date: string;
  /** At the end of the day; for today, as of now. */
  readonly deficit: number;
}

export interface BalanceResult {
  readonly deficit: number;
  readonly ends: readonly DayEnd[];
}

/** Runs the balance from the start to now. */
export function balance(input: BalanceInput): BalanceResult {
  const { hourly, waterings, offsetS, now, plant, start } = input;
  const today = localDate(now, offsetS);
  const nowHour = localHour(now, offsetS);
  const days = extend(input.days, today);
  let deficit = start ? Math.min(plant.bucket, Math.max(0, start.deficit)) : 0;
  const ends: DayEnd[] = [];
  for (const day of days) {
    if (day.date > today) break;
    // The latest press of this day wins: it filled the soil, so only what came after it counts.
    let pressed = -1;
    for (const t of waterings) {
      if (t <= now && t > pressed && localDate(t, offsetS) === day.date) pressed = t;
    }
    if (start && day.date <= start.date && pressed < 0) {
      ends.push({ date: day.date, deficit });
      continue;
    }
    const hours = hourly?.[day.date];
    const end = elapsed(day, day.date === today ? nowHour : 24, hours);
    let from = { et0: 0, rain: 0 };
    if (pressed >= 0) {
      deficit = 0;
      from = elapsed(day, localHour(pressed, offsetS), hours);
    }
    deficit = step(deficit, end.et0 - from.et0, end.rain - from.rain, plant);
    ends.push({ date: day.date, deficit });
  }
  return { deficit, ends };
}

export interface Guess extends Start {
  /** True when a rainy day was found; false when the week had none. */
  readonly rained: boolean;
}

/**
 * First run: assumes the last watering was the last day with 5 mm of rain or more. Without one, the soil is taken as
 * full the day before the first day known.
 */
export function guessWatering(days: readonly Day[], today: string, rainToday: number): Guess {
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (day.date > today) continue;
    const rain = day.date === today ? rainToday : day.rain;
    if (rain >= GUESS_RAIN_MM) return { date: day.date, deficit: 0, rained: true };
  }
  return { date: addDays(days.length > 0 ? days[0].date : today, -1), deficit: 0, rained: false };
}

/** 0 upright, 1 leaning, 2 drooping, 3 wilted: wilted exactly when it needs water. */
export type Dryness = 0 | 1 | 2 | 3;

export function dryness(deficit: number, plant: Plant): Dryness {
  const r = deficit / plant.threshold;
  if (r >= 1) return 3;
  if (r >= 0.7) return 2;
  return r >= 0.35 ? 1 : 0;
}

/** Water left before it needs watering, 1 full to 0: the soil bar. */
export function soilLeft(deficit: number, plant: Plant): number {
  return Math.min(1, Math.max(0, 1 - deficit / plant.threshold));
}

export type Verdict = "ok" | "water" | "rain";

/** `upcoming` is the effective rain still to come today and tomorrow, mm. */
export function verdict(deficit: number, upcoming: number, plant: Plant): Verdict {
  if (deficit < plant.threshold) return "ok";
  return upcoming >= deficit ? "rain" : "water";
}

/** Effective rain forecast for the rest of today and for tomorrow. */
export function upcomingRain(days: readonly Day[], today: string, rainSoFar: number): number {
  let sum = 0;
  const tomorrow = addDays(today, 1);
  for (const day of days) {
    if (day.date === today) sum += effectiveRain(Math.max(0, day.rain - rainSoFar));
    else if (day.date === tomorrow) sum += effectiveRain(day.rain);
  }
  return round(sum);
}

/**
 * Days until the deficit reaches the threshold: 0 is later today, MAX_DAYS_AHEAD + 1 is "not within that". Uses the
 * rest of today, the forecast days, then the mean ET0 of the past week with no rain.
 */
export function daysUntilDry(
  deficit: number,
  days: readonly Day[],
  today: string,
  done: { et0: number; rain: number },
  plant: Plant,
): number {
  const now = days.filter((d) => d.date === today)[0];
  const mean = meanEt0(days, today);
  let level = step(
    deficit,
    Math.max(0, (now ? now.et0 : mean) - done.et0),
    Math.max(0, (now ? now.rain : 0) - done.rain),
    plant,
  );
  if (level >= plant.threshold) return 0;
  for (let n = 1; n <= MAX_DAYS_AHEAD; n++) {
    const date = addDays(today, n);
    const day = days.filter((d) => d.date === date)[0];
    level = step(level, day ? day.et0 : mean, day ? day.rain : 0, plant);
    if (level >= plant.threshold) return n;
  }
  return MAX_DAYS_AHEAD + 1;
}

/**
 * Drops the days before `keepFrom`, folding what they did into the start, so the stored history stays 8 days long
 * and the count goes on.
 */
export function fold(
  input: { days: readonly Day[]; waterings: readonly number[]; offsetS: number; plant: Plant; start?: Start | null },
  keepFrom: string,
): { days: Day[]; start: Start | null } {
  const old = input.days.filter((d) => d.date < keepFrom);
  const days = input.days.filter((d) => d.date >= keepFrom);
  if (old.length === 0) return { days, start: input.start ?? null };
  const last = old[old.length - 1].date;
  if (input.start && input.start.date >= last) return { days, start: input.start };
  const endOfLast = Date.parse(`${addDays(last, 1)}T00:00:00Z`) - input.offsetS * 1000 - 1;
  const result = balance({ ...input, days: old, now: endOfLast });
  return { days, start: { date: last, deficit: result.deficit } };
}
