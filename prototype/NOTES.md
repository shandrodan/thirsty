# Polish notes: Thirsty

Direction picked: **A. Lamp on a shelf** for the front, **B. Halo pot's plate** for the back.
The three directions, with the alternative fronts and backs at 10x and 4x, are in `prototype/directions/`.
`node tools/directions.mjs` redraws them; `node tools/polish-shots.mjs` draws the before/after set in
`screenshots/polish/`.

## Before and after

| Frame | Before | After | Why |
| --- | --- | --- | --- |
| Water tonight (front) | Flat amber `WATER`, white `TONIGHT`, no light around either | `WATER` is a pale-tipped amber ramp with a 1 px 34% falloff ring above it and a 26% shoulder at each end; `TONIGHT` is grey `#8A8477` with no glow; a light pool sits under it on rows 14-15 | The hero word is the lamp: light falls off it, and the second line stops competing for the eye |
| Wilted plant (front) | Sprite colours only, pot read as a flat shape | Top and right edges of the leaves and the pot's rim catch a warm glare, bottom and left edges fall into shade | Inner bevel gives the pot and leaves volume instead of reading as flat blocks |
| Rest at 30% (front) | Nothing moved | One dim `#39321A` dust mote drifts right to left over the plant, one cell per 2 s, 36 s to cross | A quiet sign of life: a few pixels, never a flash |
| Watering press (front) | Six drop frames over a soil bar, no water | A blue waterline rises under the pot across the whole front, one row to three, while one drop falls; the plant straightens on the last two frames; the pool gives way to the water | The press is the moment: the water arrives before the words change |
| Rain will do it (front) | Pale blue `RAIN` on black | Same lamp recipe with a cold ramp (`#F0FAFF` to `#3E8CB8`) and a pale blue ring | One recipe, the colour follows the state |
| OK, n days (front) | Green number, grey line | Same ramp in green (`#E8FFD4` to `#2E8C46`) | Same |
| Loading (front) | Grey plant, dim dash and `LOOKING` off-centre | Grey plant, the dash and `LOOKING` centred in the message column | Nothing clipped, and the wait matches where the message lands |
| The week (back) | Bars on a plain chart, verdict in white on black | A dark plate sunk into the surface with a lit top edge, bars that cast a shadow a pixel right of themselves, today's bar the white one, and the verdict reversed out of a light block | Depth from greys: drop shadows, an inset plate, and one reverse-out for the thing you must read |

## Numbers

- Resting front, worst tick over 40 s of the mote's drift: **343 lit pixels** (budget 345).
- `npm test`: 8 tests, all pass. `tsc --noEmit`: clean.
- Colours per frame: 32 including `none`, at most; over that the frame folds into the nearest kept colour rather than
  dropping to a wrong one (this is what keeps the watering's blue water blue).
