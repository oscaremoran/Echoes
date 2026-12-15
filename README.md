# Echoes

A top-down action game in the browser. You're a claim-jumper racing Vance, a rival salvager, to the Excavator's core. **The Frontier:** cross the Dust Flats, Relay Outpost Kestrel and the Open-Cut Quarry, beat the guardian of each gate, and silence the Excavator in the Deep Bore. **The Verdant:** past the Bore's blast door, go down the Gorge, through overrun Camp Thornwell and across the Canopy Floor, to the Gardener in the Glade.

No build step and no dependencies. Open `index.html` in a browser, or serve the folder (`python3 -m http.server`). `stats.html` shows every balance number, read live from the same data files.

## Controls

| Input | Action |
|---|---|
| WASD | Move |
| Space | Dodge (a burst of speed, invulnerable for an instant at the start) · hold while standing still: injector |
| Click | Thrust combo · on a broken enemy: finisher · during/after a dodge: dodge-strike · Whip-Blade: a lash hooks an enemy, your cursor swings it, click again to fling it |
| F | Station/pickup, else weapon special |
| E | Fire the Pulse Pistol |
| X | Swap weapon |
| Tab | Lock on |
| Esc | Pause |

## Layout

| Path | What it is |
|---|---|
| `js/data.js` | All tuning: player, weapons (and the whip's swing), enemies, guardians, the Excavator, skill tree, map content, story text |
| `js/world.js` | Map generation, collision, terrain rendering |
| `js/player.js` | Player movement and combat |
| `js/enemies.js` | Enemy AI, guardians (mini-bosses) and the Excavator |
| `js/game.js` | Game loop, combat resolution, HUD, menus, saving |
| `js/verdant.js` | The Verdant: the Gardener (a beat-synced boss) and Vance's part there (the split at the Gorge, the rescue from the Matriarch, his calls from cover in the Glade, the ending) |
| `js/story.js` | Story logic for *The Big Score*: Vance's lines (in the conversation panel), the last-cam hologram replays that play when you clear an area, Kestrel's relay terminal (bring back the coils for the map and an injector), the service-tunnel bomb, and the Deep Bore ending where Vance talks you into fifty-fifty. The story text itself is in `js/data.js` (RADIO, SCENES, TUNNEL, RELAY_TEXT, ENDING, VERDANT) |
| `js/music.js` | Procedural soundtrack |
| `js/difficulty.js` | Latest difficulty-bot results (shown on the stats page) |
| `tools/difficulty/` | Headless difficulty bot — `sh tools/difficulty/run.sh` (macOS) |
