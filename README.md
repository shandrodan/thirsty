# Thirsty

A pixel pot plant on the bar that wilts as the soil dries. It works the dryness out from the weather, not from a
sensor: reference evapotranspiration minus the rain that reaches the roots, as a daily water balance. When it wants
watering it says WATER TONIGHT, or RAIN WILL DO IT if rain is coming, and a press of Start logs that someone watered it.

For outdoor plants only. The model is outdoor weather, so it says nothing about a plant in a living room.

## What the front shows

The plant stands up straight while the soil is wet and droops and turns amber as it dries. Under it, a bar shows the
water left in the soil. The words on the right say what to do:

- `WATER TONIGHT`: the deficit has reached the level for what you grow.
- `RAIN WILL DO IT`: rain in the forecast covers the gap, so you can leave it.
- `3 DAYS TO DRY` (and so on): not yet, and here is how long you have.

On a first run the app reads the last seven days and assumes the last watering was the last day with 5 mm of rain or
more, so the plant starts in a real state instead of waiting for a press.

## Controls

| Control | Action |
| --- | --- |
| Start | Log a watering now. Drops fall, the plant stands up, the soil bar fills. |
| OK (hold) | Undo the last watering. One hold removes one. |
| OK (short) | Drop the wheel's pick on the back chart; it goes back to the last watering. |
| Wheel turn | Step through the seven days on the back chart. |
| Start (hold) | Play a fast hot July week, so the plant wilts and recovers in a few seconds. Start again stops it. |
| Back | Quit, or stop the July week. |

## The back screen

Seven days of bars: water lost that day, rain as a hollow frame, and a mark on each day someone pressed Start.
Under them, when someone last watered and how long the plant has.

## Settings

- **What grows**: balcony pots, garden bed or lawn. Pots dry fastest and get the smallest bucket; a lawn holds more.
- **Place**: a fixed location, or Auto. Auto asks get.geojs.io where the bar is and falls back to a labelled demo
  week when that fails.
- **Light when it needs water**: after 17:00, the LED blinks once when the plant reaches WATER TONIGHT. Once a day.

## Run and debug

Install and test:

```sh
npm install
npm test              # builds, then node --test test/*.test.mjs (the water balance)
npm run build         # dist/io.github.shandrodan.thirsty.tgz
npm run typecheck
```

On BUSY Bar Emulator (macOS or Windows), `<cli>` is `~/.busy-emulator/bin/busy-emulator` on macOS and
`%LOCALAPPDATA%\busy-emulator\bin\busy-emulator.exe` on Windows. A folder the emulator did not create needs
`<cli> trust .` once, confirmed in its window.

```sh
<cli> dev --once            # build, install and start the app
<cli> logs --since-run      # console output, and why the app ended
<cli> screenshot --scale 8  # front screen; add --back for the back one
<cli> press start           # also ok, back, up, down; --hold 800 for a hold
<cli> time advance 6h       # the 3-hour weather refresh
<cli> settings set what=bed --restart
<cli> stop
```

On a BUSY Bar over USB:

```sh
npm run build && npm run app:install && npm run app:run
npm run app:stop
```

## Data and licences

- **Open-Meteo** (`api.open-meteo.com`) for daily and hourly reference evapotranspiration (FAO-56 ET0) and rain, one
  read at start and every 3 hours. Keyless. Data is CC BY 4.0, from open-meteo.com.
- **get.geojs.io** (`get.geojs.io/v1/ip/geo.json`) for a rough city and coordinates, only when Place is Auto. Free and
  keyless, no account. Nothing about you is sent: it answers where the request came from, and the app keeps it on the
  bar.
- The bundled hot July week in `src/sample.ts` is written by hand for the demo, not real measurements.

## Layout

- `src/main.ts`: the app: the balance, the controls, the timers.
- `src/balance.ts`: the water balance and the verdict. `src/view.ts`: what the two screens show, from that.
- `src/screen.ts`, `src/art.ts`: the front, drawn pixel by pixel. `src/back.ts`: the seven-day chart.
- `src/weather.ts`: the Open-Meteo and geojs request and parsers. `src/sample.ts`: the bundled week.
- `src/appmeta/settings.json`: the settings above.
- `test/`: the balance, no device and no network.
- `docs/PROJECT.md`: the spec and the decisions taken while building it.
- `screenshots/`: front and back pictures. `prototype/`: the design directions.
  The pictures in `screenshots/` come from the drawing code through `tools/mockbar`, so they are the
  bar's pixels; the catalog pass on the emulator takes the final ones.
- `tools/preview.mjs`, `tools/make-icons.mjs`, `tools/directions.mjs`, `tools/polish-shots.mjs`: the design-time
  scripts. None of them ships in the app package.

## Assets

The app has no bundled images, animations or sounds. The plant and the chart are drawn at run time by
`src/screen.ts` and `src/back.ts`, and the icons in `src/appmeta/` come from `tools/make-icons.mjs`. Nothing here is a
placeholder from the template.
