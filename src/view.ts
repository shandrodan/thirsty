/**
 * What the screens show, worked out from the weather, the presses and the clock. Pure: the tests, the mockbar screens and
 * the app all read the same numbers from here, so a screenshot can be traced back to a case.
 */
import {
  balance,
  daysUntilDry,
  dryness,
  type Day,
  type Dryness,
  type Start,
  type Verdict,
  localDate,
  localHour,
  meanEt0,
  soilLeft,
  upcomingRain,
  verdict,
  type Plant,
} from "./balance.ts";

/** One column of the back chart. */
export interface DayRow {
  readonly date: string;
  /** Two letters: the weekday. */
  readonly label: string;
  /** Water that left the soil that day, mm. */
  readonly loss: number;
  readonly rain: number;
  /** A watering press landed on this day. */
  readonly watered: boolean;
  readonly today: boolean;
  /** The deficit at the end of the day; for today, as of now. */
  readonly deficit: number;
}

/** Everything the two screens draw. */
export interface View {
  /** Water in the soil, 0 (dry) to 1 (just watered). */
  readonly deficit: number;
  readonly dryness: Dryness;
  readonly soil: number;
  readonly verdict: Verdict;
  /** Days until it needs water; 0 is later today. */
  readonly daysTo: number;
  /** The weather is a stand-in, not this place. */
  readonly demo: boolean;
  /** How long since the last good read, or null when there has never been one. */
  readonly ageMs: number | null;
  /** The seven days of the chart, oldest first, today last. */
  readonly rows: readonly DayRow[];
  /** The last watering press, epoch ms, or null. */
  readonly lastWatered: number | null;
  /** Its weekday and clock time, ready for the back screen: "TUE 19:40". */
  readonly lastWateredText: string;
  readonly hasWeather: boolean;
}

export interface ViewInput {
  readonly now: number;
  readonly offsetS: number;
  /** Oldest first. */
  readonly days: readonly Day[];
  readonly waterings: readonly number[];
  readonly plant: Plant;
  readonly start?: Start | null;
  readonly demo: boolean;
  /** Epoch ms of the last good read, or 0 when there has never been one. */
  readonly lastOk: number;
}

const DAY_NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const CHART_DAYS = 7;

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** "TUE 19:40" at the place's own clock. */
export function clockText(ms: number, offsetS: number): string {
  const d = new Date(ms + offsetS * 1000);
  const day = DAY_NAMES[d.getUTCDay()];
  return `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function view(input: ViewInput): View {
  const { now, offsetS, plant, waterings } = input;
  const today = localDate(now, offsetS);
  // Oldest first, whatever order they arrive in: the balance walks the list once, forwards.
  const days = input.days.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const result = balance({ days, hourly: undefined, waterings, offsetS, now, plant, start: input.start ?? null });

  // The rest of today as far as it has got, so "dry in" counts from where the soil is now.
  const nowHour = localHour(now, offsetS);
  const todayRow = days.filter((d) => d.date === today)[0];
  const done = {
    et0: todayRow ? (todayRow.et0 * nowHour) / 24 : 0,
    rain: todayRow ? (todayRow.rain * nowHour) / 24 : 0,
  };
  const upcoming = upcomingRain(days, today, done.rain);
  const daysTo = daysUntilDry(result.deficit, days, today, done, plant);

  const ends = new Map<string, number>();
  for (const end of result.ends) ends.set(end.date, end.deficit);

  const rows: DayRow[] = [];
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const date = days.length > 0 ? shiftDate(today, -i) : today;
    const day = days.filter((d) => d.date === date)[0];
    // A day the weather does not cover (the app kept counting) gets the week's mean, as the balance does.
    const loss = day ? day.et0 : meanEt0(days, today);
    const rain = day ? day.rain : 0;
    const d = new Date(Date.parse(`${date}T00:00:00Z`) + 12 * 3600_000);
    rows.push({
      date,
      label: DAY_NAMES[d.getUTCDay()].slice(0, 2),
      loss,
      rain,
      watered: waterings.some((t) => t <= now && localDate(t, offsetS) === date),
      today: date === today,
      deficit: ends.has(date) ? ends.get(date)! : result.deficit,
    });
  }

  const lastWatered = waterings.filter((t) => t <= now).sort((a, b) => a - b).pop() ?? null;

  return {
    deficit: result.deficit,
    dryness: dryness(result.deficit, plant),
    soil: soilLeft(result.deficit, plant),
    // A day that reaches the threshold only later today still needs water today: that is `water`, not `ok`.
    verdict: daysTo === 0 ? (upcoming >= result.deficit ? "rain" : "water") : verdict(result.deficit, upcoming, plant),
    daysTo,
    demo: input.demo,
    ageMs: input.lastOk > 0 ? Math.max(0, now - input.lastOk) : null,
    rows,
    lastWatered,
    lastWateredText: lastWatered === null ? "NONE YET" : clockText(lastWatered, offsetS),
    hasWeather: input.days.length > 0,
  };
}

/** A date shifted by whole days, without depending on the local clock. */
export function shiftDate(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** The hero word or digits, and the line under it, for each state of the front. */
export function message(v: View): { hero: string; line: string } {
  if (v.verdict === "water") return { hero: "WATER", line: "TONIGHT" };
  if (v.verdict === "rain") return { hero: "RAIN", line: "WILL DO IT" };
  // One day is "1 DAY", not "1 DAYS": the line is read at a glance and a wrong plural reads as a bug.
  return { hero: String(v.daysTo), line: v.daysTo === 1 ? "DAY TO DRY" : "DAYS TO DRY" };
}
