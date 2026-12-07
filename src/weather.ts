/** Reads the two public answers the app uses. Pure: the fetching is in main.ts. */
import type { Day, Hours } from "./balance.ts";

export const GEO_URL = "https://get.geojs.io/v1/ip/geo.json";

export interface Place {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  /** The place is a stand-in, not where the bar is. */
  readonly demo?: boolean;
}

export const DEMO_PLACE: Place = { name: "London", lat: 51.51, lon: -0.13, demo: true };

export interface Forecast {
  readonly offsetS: number;
  readonly days: Day[];
  readonly hourly: Record<string, Hours>;
}

/** Two decimals are about 1 km: enough for weather, and no more of the place is sent. */
export function forecastUrl(place: { lat: number; lon: number }): string {
  return (
    "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${place.lat.toFixed(2)}&longitude=${place.lon.toFixed(2)}` +
    "&daily=et0_fao_evapotranspiration,precipitation_sum" +
    "&hourly=et0_fao_evapotranspiration,precipitation" +
    "&past_days=7&forecast_days=2&timezone=auto"
  );
}

const asObj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const amount = (v: unknown): number => (typeof v === "number" && v > 0 && v < 1000 ? v : 0);

/** Null when the answer has no usable days. */
export function parseForecast(json: unknown): Forecast | null {
  const root = asObj(json);
  const daily = asObj(root.daily);
  const dates = asList(daily.time);
  const et0 = asList(daily.et0_fao_evapotranspiration);
  const rain = asList(daily.precipitation_sum);
  const days: Day[] = [];
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    // A day with no ET0 would count as no drying at all: leave it out, and the app fills it from the week's mean.
    if (typeof date !== "string" || typeof et0[i] !== "number") continue;
    days.push({ date: date.slice(0, 10), et0: amount(et0[i]), rain: amount(rain[i]) });
  }
  if (days.length === 0) return null;

  const hourly = asObj(root.hourly);
  const times = asList(hourly.time);
  const hourEt0 = asList(hourly.et0_fao_evapotranspiration);
  const hourRain = asList(hourly.precipitation);
  const byDate: Record<string, { et0: number[]; rain: number[] }> = {};
  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    if (typeof time !== "string") continue;
    const date = time.slice(0, 10);
    const hour = Number(time.slice(11, 13));
    const entry = byDate[date] || (byDate[date] = { et0: [], rain: [] });
    entry.et0[hour] = amount(hourEt0[i]);
    entry.rain[hour] = amount(hourRain[i]);
  }
  const offset = root.utc_offset_seconds;
  return { offsetS: typeof offset === "number" ? offset : 0, days, hourly: byDate };
}

/** The firmware's fonts and the pixel face have only ASCII. */
export function asciiName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .trim();
}

/** get.geojs.io answers coordinates as strings. */
export function parseGeo(json: unknown): Place | null {
  const o = asObj(json);
  const lat = Number(o.latitude);
  const lon = Number(o.longitude);
  if (typeof o.latitude !== "string" && typeof o.latitude !== "number") return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  const city = typeof o.city === "string" ? o.city : typeof o.country === "string" ? o.country : "";
  return { name: asciiName(city) || "Your area", lat, lon };
}

/** A fixed place from the `location` setting; null in `auto` mode, which gives an app no coordinates. */
export function settingPlace(value: unknown): Place | null {
  const o = asObj(value);
  if (o.mode !== "fixed" || typeof o.lat !== "number" || typeof o.lon !== "number") return null;
  if (!(Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180)) return null;
  return { name: asciiName(typeof o.name === "string" ? o.name : "") || "Your place", lat: o.lat, lon: o.lon };
}
