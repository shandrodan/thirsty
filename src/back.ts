/**
 * The back screen, 160 x 80 with the right 12 px left to the firmware.
 *
 * A quiet version of the front, in the order a gardener reads it: what grows and how fresh the weather is, a seven
 * day chart of what the weather took out of the soil and what rain put back, then the verdict in the biggest face.
 *
 * The direction is a dark plate sunk into the surface: the bars hang from a lit baseline with a shadow a pixel right
 * of each, today's bar is the one white one, and the verdict is reversed out of a light block along the bottom. The
 * back is monochrome, so "blue bars for rain" becomes a shape: water lost is solid, rain is a hollow frame. Pure: the
 * tests and the mockbar screens read the same elements.
 */
import type { DayRow, View } from "./view.ts";

/** The app's area: the right 12 px of the 160 belong to the firmware's status bar. */
export const BACK_W = 148;
export const WHITE = "#FFFFFFFF";
export const GREY = "#888888FF";
export const FAINT = "#444444FF";
export const DIVIDER = "#111111FF";

const LEFT = 4;
const RIGHT = 142;
/** One day: a 16 px column, eight of loss and six of rain inside it, seven of them fill the plate. */
export const COL_W = 20;
const BAR_W = 8;
const RAIN_W = 6;
/** The chart's baseline and how tall the week's biggest day stands above it. */
const BASE_Y = 40;
const CHART_H = 22;
const MIN_SCALE_MM = 6;
const LABEL_Y = 42;
const RULE_Y = 52;
const LAST_Y = 54;
const VERDICT_Y = 65;

/** The smallest element the back needs; `render()` would build the same, so it is cheaper to make it directly. */
export interface BackElement {
  readonly id: string;
  readonly type: "text" | "rectangle";
  readonly text?: string;
  readonly font?: string;
  readonly color?: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
  readonly fill?: string;
  readonly fill_colors?: readonly string[];
  readonly border_width?: number;
  readonly border_color?: string;
  readonly align?: string;
  readonly z_index?: number;
  readonly display?: string;
}

const text = (id: string, value: string, x: number, y: number, font: string, color: string, align = "top_left", z = 3): BackElement => ({
  id,
  type: "text",
  text: value,
  font,
  color,
  x,
  y,
  align,
  z_index: z,
});

const box = (id: string, x: number, y: number, width: number, height: number, color: string, outline = false, z = 1): BackElement => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
  fill: "solid",
  fill_colors: outline ? ["#00000000"] : [color],
  border_width: outline ? 1 : 0,
  ...(outline ? { border_color: color } : {}),
  z_index: z,
});

/** Type with a shadow one row under and a pixel right: the light comes from the top left, so the shadow sits low. */
function shadow(out: BackElement[], id: string, value: string, x: number, y: number, font: string, color: string, align = "top_left"): void {
  out.push(text(`${id}_s`, value, x + 1, y + 1, font, "#333333FF", align, 2));
  out.push(text(id, value, x, y, font, color, align, 3));
}

/** How many mm the chart's full height stands for: the week's biggest value, never under 6 mm. */
export function chartScale(rows: readonly DayRow[]): number {
  let most = 0;
  for (const row of rows) most = Math.max(most, row.loss, row.rain * 0.8);
  return Math.max(MIN_SCALE_MM, Math.ceil(most));
}

/** A value in mm as a bar height in px: 1 px for anything just above 0, so a drizzle still shows. */
export function barHeight(mm: number, scale: number): number {
  if (mm <= 0) return 0;
  return Math.max(1, Math.min(CHART_H, Math.round((mm / scale) * CHART_H)));
}

/** How fresh the weather is, in the few characters the back has room for. */
export function ageText(ageMs: number | null, demo: boolean): string {
  if (demo) return "DEMO WEEK";
  if (ageMs === null) return "NO WEATHER";
  const h = Math.floor(ageMs / 3_600_000);
  if (h < 1) return "LIVE";
  if (h < 48) return `${h} H OLD`;
  return `${Math.floor(h / 24)} D OLD`;
}

/** The verdict, in the words the front uses. */
export function verdictText(v: View): string {
  if (v.verdict === "water") return "WATER TONIGHT";
  if (v.verdict === "rain") return "RAIN WILL DO IT";
  if (v.daysTo > 14) return "TWO DRY WEEKS";
  return `${v.daysTo} DAY${v.daysTo === 1 ? "" : "S"} TO DRY`;
}

export interface BackInput {
  readonly view: View;
  /** 0..6: the day the wheel picked, or null. */
  readonly selected: number | null;
  /** What grows, short: POTS, BED, LAWN. */
  readonly what: string;
}

/** Every element of the back screen, by id. */
export function backScreen(input: BackInput): BackElement[] {
  const { view: v, selected } = input;
  const out: BackElement[] = [];
  const mm = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

  // The plate: a dark block sunk into the surface, lit along its top edge and falling into black below.
  out.push(box("B_plate", 2, 2, 144, 52, "#1C1C1CFF", false, 0));
  out.push(box("B_plate_t", 2, 2, 144, 1, "#3A3A3AFF", false, 1));
  out.push(box("B_plate_b", 2, 53, 144, 1, "#000000FF", false, 1));

  shadow(out, "B_hdr", "THIRSTY", LEFT + 2, 5, "small", "#DDDDDDFF");
  shadow(out, "B_state", ageText(v.ageMs, v.demo), RIGHT - 2, 5, "small", GREY, "top_right");

  const scale = chartScale(v.rows);
  for (let i = 0; i < v.rows.length; i++) {
    const row = v.rows[i];
    const x = LEFT + 8 + i * COL_W;
    const picked = selected === i;
    // Each bar hangs from the baseline and casts its own shadow a pixel right: the depth is in the doubling.
    const h = barHeight(row.loss, scale);
    if (h > 0) {
      out.push(box(`B_d${i}_sh`, x + 1, BASE_Y - h + 1, BAR_W, h, "#202020FF", false, 1));
      out.push(box(`B_d${i}_e`, x, BASE_Y - h + 1, BAR_W, h, picked ? WHITE : row.today ? "#F0F0F0FF" : "#9A9A9AFF", false, 2));
    }
    const rain = barHeight(row.rain * 0.8, scale);
    if (rain > 0) {
      out.push(box(`B_d${i}_r`, x + BAR_W + 1, BASE_Y - rain + 1, RAIN_W, rain, picked ? WHITE : "#6E6E6EFF", true, 2));
    }
    if (row.watered) out.push(box(`B_d${i}_w`, x, 8, 3, 1, WHITE, false, 2));
    out.push(text(`B_d${i}_l`, row.label, x, LABEL_Y, "small", picked || row.today ? WHITE : "#666666FF", "top_left", 3));
    if (picked) out.push(box(`B_d${i}_s`, x, LABEL_Y + 8, COL_W - 6, 1, WHITE, false, 2));
  }

  out.push(box("B_rule", 2, RULE_Y, 144, 1, "#4A4A4AFF", false, 1));

  // The line under the chart: the day the wheel picked, or, at rest, the last watering.
  if (selected !== null && v.rows[selected]) {
    const row = v.rows[selected];
    shadow(out, "B_last_a", `${row.label} ${mm(row.loss)} MM LOST`, LEFT + 2, LAST_Y, "small", WHITE);
    const rain = row.rain > 0 ? `RAIN ${mm(row.rain)}` : "NO RAIN";
    shadow(out, "B_last_b", `${rain}${row.watered ? "  WATERED" : ""}`, RIGHT - 2, LAST_Y, "small", GREY, "top_right");
  } else {
    shadow(out, "B_last_a", "LAST WATERED", LEFT + 2, LAST_Y, "small", GREY);
    shadow(out, "B_last_b", v.lastWateredText, RIGHT - 2, LAST_Y, "small", WHITE, "top_right");
  }

  // The verdict: a light block along the bottom, black type reversed out of it, the only reverse-out on the screen.
  out.push(box("B_slab", 2, VERDICT_Y, 144, 12, "#EDEDEDFF", false, 0));
  out.push(box("B_slab_t", 2, VERDICT_Y, 144, 1, "#FFFFFFFF", false, 1));
  out.push(box("B_slab_b", 2, VERDICT_Y + 11, 144, 1, "#999999FF", false, 1));
  out.push(text("B_verdict", verdictText(v), LEFT, VERDICT_Y + 1, "large", "#000000FF", "top_left", 2));
  out.push(text("B_what", input.what, RIGHT, VERDICT_Y + 4, "small", "#444444FF", "top_right", 2));

  return out;
}
