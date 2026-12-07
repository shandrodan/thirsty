/**
 * The bundled weather: a hot July week, used when the app cannot reach the network on its first run, and by the July
 * preview that Start held plays. Pure, so the tests and the app read the same numbers.
 *
 * The days are shifted onto the real calendar, ending the day before today: a sample that always says "3 July" would
 * look like a bug on a bar that says December.
 */
import { addDays, type Day } from "./balance.ts";

/** A blazing week with a downpour on its fourth day. ET0 in mm, rain in mm. */
const HOT_WEEK: readonly Day[] = [
  { date: "2026-07-01", et0: 5.9, rain: 0 },
  { date: "2026-07-02", et0: 6.4, rain: 0 },
  { date: "2026-07-03", et0: 5.6, rain: 0 },
  { date: "2026-07-04", et0: 5.2, rain: 6.5 },
  { date: "2026-07-05", et0: 6.1, rain: 0 },
  { date: "2026-07-06", et0: 6.6, rain: 0 },
  { date: "2026-07-07", et0: 5.8, rain: 0 },
];

/** Today in the same hot week: the plant dries through the afternoon. */
const HOT_TODAY = { et0: 6.2, rain: 0 };

/** The bundled week, ending the day before `today`, with today's own line. */
export function sampleDays(today: string): Day[] {
  const out: Day[] = [];
  for (let i = 0; i < HOT_WEEK.length; i++) {
    out.push({ ...HOT_WEEK[i], date: addDays(today, i - HOT_WEEK.length) });
  }
  out.push({ ...HOT_TODAY, date: today });
  return out;
}

/** How long each preview day takes to pass: a hot week in 2 s a day, so a judge sees it wilt inside 20 s. */
export const PREVIEW_DAY_MS = 2000;
/** The day the preview's own watering press lands on, 0-based: after three dry days the soil is at the threshold. */
export const PREVIEW_WATER_DAY = 3;

/** The preview's days: the bundled week, shifted so it starts today, with `extra` days on the end. */
export function previewDays(today: string, extra: number): Day[] {
  const out: Day[] = [{ ...HOT_TODAY, date: today }];
  for (let i = 0; i < extra; i++) {
    out.push({ ...HOT_WEEK[i % HOT_WEEK.length], date: addDays(today, i + 1) });
  }
  return out;
}
