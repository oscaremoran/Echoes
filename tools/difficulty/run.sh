#!/bin/sh
# Headless difficulty test: runs the bot through each area, mini-boss and boss scenario, 12 times per skill level.
# Usage (from the project root; uses macOS's built-in JavaScriptCore):
#   sh tools/difficulty/run.sh           print a table
#   sh tools/difficulty/run.sh --write   also regenerate js/difficulty.js for the stats page
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
T=tools/difficulty; J=js; CFG=$(mktemp)
echo 'var TRIALS=12;' > $CFG
if [ "$1" = "--write" ]; then
  echo 'var OUT=[];' >> $CFG
  OUTF=$(mktemp)
  $JSC $T/stub.js $J/core.js $J/music.js $J/data.js $J/world.js $J/player.js $J/enemies.js $J/game.js $J/story.js $J/verdant.js $J/intro.js $T/bot.js $CFG $T/run.js $T/emit.js > $OUTF
  sed '/^@@BEGIN$/,$d' $OUTF
  sed '1,/^@@BEGIN$/d' $OUTF > $J/difficulty.js
  rm -f $OUTF; echo "wrote $J/difficulty.js"
else
  $JSC $T/stub.js $J/core.js $J/music.js $J/data.js $J/world.js $J/player.js $J/enemies.js $J/game.js $J/story.js $J/verdant.js $J/intro.js $T/bot.js $CFG $T/run.js
fi
rm -f $CFG
