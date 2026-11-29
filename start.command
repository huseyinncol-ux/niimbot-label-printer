#!/bin/bash
# Double-click this file (or right-click > Open the first time) to start the label printer.
cd "$(dirname "$0")"
PORT=8080
URL="http://localhost:$PORT/"

echo "Label printer is running at $URL"
echo "Leave this window open while you print. Close it (or press Control-C) to stop."
echo

( sleep 1.5; open -a "Google Chrome" "$URL" ) &

if [ -x /usr/bin/python3 ] || command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v node >/dev/null 2>&1; then
  exec node server.mjs
else
  echo "Neither Python 3 nor Node.js was found."
  echo "In Terminal, run:  xcode-select --install   (installs Python 3), then try again."
  read -n 1 -s -r -p "Press any key to close."
fi
