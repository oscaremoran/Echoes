#!/bin/sh
# Headless difficulty test: runs the bot through each area and the boss, 12 times per skill level.
# Usage: sh tools/difficulty/run.sh   (from the project root; uses macOS's built-in JavaScriptCore)
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
T=tools/difficulty; J=js
echo 'var TRIALS=12;' > /tmp/echoes-trials.js
$JSC $T/stub.js $J/core.js $J/music.js $J/data.js $J/world.js $J/player.js $J/enemies.js $J/game.js $T/bot.js /tmp/echoes-trials.js $T/run.js
