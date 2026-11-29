# Tumble Yard — a physics sandbox

![make.fun](https://img.shields.io/badge/make.fun-bounty-7c5cff)
![game](https://img.shields.io/badge/game-physics%20sandbox-f2c14e)
![license](https://img.shields.io/badge/license-MIT-green)

**Tumble Yard** is a complete 2D physics sandbox that runs offline in desktop
Chrome from static files — no library, no network request, just canvas and a
rigid-body engine written from scratch.

## Play

Open `game/index.html` (or serve `game/` with any static server) and build:

- **Build toolbar** (keys 1–9): Grab, Block, Plank, Ball, Wheel, Rope, Rover,
  Bomb, Erase. Click to drop parts, drag to string a rope, drag bodies around
  with the grab tool. `Q` / `E` rotates the part you are about to place.
- **Drive the rover** with `A` / `D` (or arrow keys). It is a real vehicle:
  a wooden chassis on two motor wheels pinned by axle constraints.
- **Moon gravity** (`G`), **pause** (Space), **reset** (`R`), **clear** (`C`),
  **mute** (`M`).
- **Sounds** are synthesized with WebAudio — thuds, pops, clanks, a boom and
  a win chime. No audio files.

## The physics

`game/src/physics.js` is a small rigid-body engine: circles and oriented
boxes, SAT collision detection with two-point face contacts, sequential
impulses with accumulated normal/friction clamping, distance constraints
(ropes, axles), motor wheels, and sleeping bodies so tall stacks stay
standing instead of walking themselves off their feet. Gravity, stacking,
toppling, swinging, rolling and explosions all come out of the same solver.

## Trials — goals beyond free play

- **Topple the Tower**: swing the wrecking ball (drag it back, let go) and
  knock the blocks off the platform.
- **Bridge the Gap**: span the pit with planks and rope, then drive the rover
  to the flag. The bridge has to hold.
- **Basket Bonanza**: drop 5 balls into the golden basket.

Stars are kept per trial; the scoreboard is in the header.

## Screenshots

Deterministic scenes, staged by `game/src/shots.js` from the same builders
the player uses (`?shot=yard|collapse|drive|build&seed=1`):

1. `1-yard.png` — the free-play yard, parts in motion
2. `2-collapse.png` — the wrecking ball meets the tower
3. `3-drive.png` — the rover mid-flight over the pit
4. `4-build.png` — a bridge half-built: deck plank, plank mid-drop, rope coil

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `/output/dossier.json`
with the vendored `vendor/makefun-game.ts`. It is deterministic: two runs
write the same bytes.

## License

MIT — see `LICENSE`.
