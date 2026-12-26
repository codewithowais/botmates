#!/bin/zsh -l
# Double-click to start BotMates and open it in the browser. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
(for i in {1..60}; do sleep 0.5; curl -s -o /dev/null http://localhost:4747/ && break; done; open "http://localhost:4747/?key=$(cat data/key)") &
exec npm start
