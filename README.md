# Echoes — The Frontier

A top-down action game in the browser: the first region of *Echoes*, playable as a vertical slice. Cross the Dust Flats, Relay Outpost Kestrel and the Open-Cut Quarry, beat the mini-boss guarding each gate, and silence the Excavator in the Deep Bore.

No build step and no dependencies. Open `index.html` in a browser, or serve the folder (`python3 -m http.server`). `stats.html` shows every balance number, read live from the same data files.

## Controls

| Input | Action |
|---|---|
| WASD | Move |
| Space | Dodge (a burst of speed — no invulnerability) |
| Click | Thrust chain · on a broken enemy: finisher · during/after a dodge: dodge-strike |
| Right-click | Heavy (hold to charge) |
| F | Tap: finisher, station/pickup, else weapon special · Hold: injector |
| E | Fire the Pulse Pistol |
| X | Swap weapon |
| Tab | Lock on |
| Esc | Pause |

## Layout

| Path | What it is |
|---|---|
| `js/data.js` | All tuning: player, weapons, enemies, mini-bosses, the Excavator, skill tree, map content |
| `js/world.js` | Map generation, collision, terrain rendering |
| `js/player.js` | Player movement and combat |
| `js/enemies.js` | Enemy AI, mini-bosses and the Excavator |
| `js/game.js` | Game loop, combat resolution, HUD, menus, saving |
| `js/story.js` | Story logic: reading logs, Kestrel's relay terminal (the coil lead), the log archive and the ending. The story text itself is in `js/data.js` (LOGS, RELAY_TEXT, ENDING) |
| `js/music.js` | Procedural soundtrack |
| `js/difficulty.js` | Latest difficulty-bot results (shown on the stats page) |
| `tools/difficulty/` | Headless difficulty bot — `sh tools/difficulty/run.sh` (macOS) |
