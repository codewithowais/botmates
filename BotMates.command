#!/bin/zsh -l
# Double-click to start BotMates and open it in the browser. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
(sleep 2; open http://localhost:4747) &
exec npm start
