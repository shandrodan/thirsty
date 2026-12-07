# Thirsty

Water the garden only when it actually needs it. A pixel pot plant stands up straight while the soil
is wet, then droops and turns from green to amber as it dries. The front says `WATER TONIGHT`, or
`RAIN WILL DO IT` when rain is coming. One press logs a watering, and the plant perks up.

Status: idea, nothing built. From the weak-category ideation of 2026-12-07.

Category: `smart-home` (sensors, climate; garden watering is a common Home Assistant job).

ID: `io.github.shandrodan.thirsty` (28 characters).

## Concept

- It does what a soil moisture sensor does, without the sensor: it works out how much water left the
  soil from the weather, and how much came back as rain.
- The model is the one farmers and irrigation controllers use: reference evapotranspiration (FAO-56
  ET0) and rainfall, as a daily water balance. Open-Meteo gives both, keyless.
- One press is the only input. The app does the remembering.

## The first 5 seconds (what a judge sees)

1. The plant is already in a state on first launch, not waiting for a press: the app reads the last 7
   days of weather and assumes the last watering was the last day with 5 mm of rain or more.
2. The front: plant on the left (droop and colour show the dryness), `WATER TONIGHT` or `OK 2 DAYS`
   on the right.
3. A press: water drops fall as an animation, the plant stands up, the bar under it fills blue.

## Why the desk beats the phone

The watering question gets asked by whoever walks past the window, not by the phone owner. A plant
on the bar answers everyone at home at a glance, and the one press means anyone can log it, so
nobody waters twice.

## Catalog gap (evidence)

No live or waiting catalog app matches evapotranspiration, irrigation or watering the garden
(searched 2026-12-07 across 307 profiles and the PRs up to #420). The only plant app is the hidden
`io.ncoooooper.plantpour`, a manual log whose source is gone. Weather apps don't model soil.

## The water balance

Daily, in millimetres of water:

```
deficit = deficit + ET0 × crop factor − effective rain      (floor 0, cap at the bucket size)
```

- **Effective rain:** rain under 2 mm in a day is ignored (it doesn't reach roots), 80% of the rest counts.
- **Watering press:** sets the deficit to 0.
- **Per type** (one setting, `what`):

  | What | Crop factor | Bucket (mm) | Water when deficit ≥ |
  | --- | --- | --- | --- |
  | Balcony pots | 1.0 | 10 | 6 mm |
  | Garden bed | 0.8 | 25 | 15 mm |
  | Lawn | 0.9 | 30 | 20 mm |

  Pots get the small bucket: they dry fastest. The numbers are reasonable starting points, not
  agronomy; the open questions ask for a sanity check.

- **Forecast:** if tomorrow's forecast rain covers the deficit, the message is `RAIN WILL DO IT`
  instead of `WATER TONIGHT`, and the plant gets a small cloud above it.
- **Today:** today's ET0 is counted as the hours pass (hourly ET0 from Open-Meteo), so the plant
  wilts a little through a hot afternoon.

## Screens

- **Front:** a 14×16 pixel plant on the left in 4 states (upright green, slight lean, drooping
  yellow-green, wilted amber), a 1 px soil bar under it, and the message in the largest font that fits.
- **Front, watering:** a short `.anim` of drops, the plant rises, the bar fills.
- **Back:** a 7-day chart: bars for daily water loss, blue bars for rain, a mark on each watering
  press. Below: `LAST WATERED: TUE 19:40 · DRY IN 2 DAYS`.

## Controls

| Control | Action |
| --- | --- |
| Start | Log a watering now. |
| OK (long) | Undo the last watering (pressed by mistake). |
| Wheel | Move through the 7 days on the back chart. |
| Back | Quit. |

## Settings

- `location`: `geolocation`, default `auto`. Same plan as Weather Song: fixed place, else a keyless IP
  lookup, else a labelled demo place.
- `what`: enum `pots` / `bed` / `lawn`, default `pots`.
- `remind`: boolean, default on. When it turns to `WATER TONIGHT` after 17:00, the LEDs blink once.

## MVP scope

- One planting, the daily balance from Open-Meteo, the forecast check, the watering press and undo,
  the 7-day back chart, the first-run guess.

## Out of scope

- Several plants or zones.
- Indoor plants (outdoor ET0 says nothing about a living room).
- Controlling a valve or a Home Assistant irrigation switch.

## Technical notes

- One request at start and every 3 hours:
  `api.open-meteo.com/v1/forecast?latitude=…&longitude=…&daily=et0_fao_evapotranspiration,precipitation_sum&hourly=et0_fao_evapotranspiration&past_days=7&forecast_days=2&timezone=auto`.
  Tested 2026-12-07: the daily part returned 9 days of ET0 and rain (Berlin: 0.14-0.50 mm/day in
  December, so in winter the plant barely moves, which is right).
- Store the deficit history (8 days of numbers) and the watering times in `localStorage`. Write only
  on a press and once a day.
- If the network fails, keep counting with the last known daily ET0 and show a small grey dot on the
  back: `WEATHER 6H OLD`.

## Open questions

1. Winter: the plant will look healthy for weeks. Fine (it's true), but a judge testing in December
   sees little change. The 20 s preview idea from Dawn could work here: Start held = fast-forward a hot
   July week.
2. Are the bucket and threshold numbers sensible? Check against FAO-56 tables or a gardener.
3. Is this Smart Home or Utilities? Probably Smart Home, but a moderator may move it.

## Build status

Built and verified here:

- The water balance is one pure module, `src/balance.ts`: ET0 times the crop factor, effective rain, per-type buckets
  and thresholds, the watering reset, the fold of old days, the first-run guess from the last 5 mm rainy day, and the
  forecast check that turns `WATER TONIGHT` into `RAIN WILL DO IT`. Eight tests in `test/balance.test.mjs` pass with
  `node --test`.
- The app runs on `tools/mockbar`: the front draws the 14 x 16 plant in its four dryness states, the soil bar, and the
  message; Start logs a watering and the plant stands up within one frame. Screenshots: `screenshots/front-1@8x.png`
  (resting), `front-2-watering@8x.png` (the press), `front-3-watered@8x.png` (settled), plus the 72 x 16 catalog PNG.
- Settings for `what`, `location` and `remind` are described in `src/appmeta/settings.json`.

Not built yet: the 7-day back chart (`src/back.ts` exists and is drawn, but no test covers it), the wheel and OK-held
undo on screen, the July fast-forward on Start held, the LED reminder, the prototype canvas and its notes.

Done for the catalog: the app icons (`tools/make-icons.mjs`), `LICENSE`, `catalog.json` and `README.md`.

Needs the BUSY Bar Emulator, in this order, which only the owner runs:

1. `busy-emulator dev --once`, then `logs --since-run`: no error, and the app stays up.
2. `screenshot --scale 8` and `--back --scale 4`: both screens, with the back chart legible.
3. `press start`: the drops play and the plant stands up; `press ok --hold 800`: the watering is undone.
4. `press up` six times, then `press down`: the wheel walks the seven days and the picked day is underlined.
5. `time advance 6h`: the 3-hour refresh fires; with the network off, the back says how old the weather is.
6. `settings set what=bed --restart`, then `what=lawn`: each type shows its own bucket and threshold.
7. `firmware use previous`, `dev --once`, then `firmware use latest`: no crash on 1.3.1.
