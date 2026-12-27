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
  # no-cache: without it Chrome mixes old and new files after an update.
  exec python3 -c '
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
' "$PORT"
elif command -v node >/dev/null 2>&1; then
  exec node server.mjs
else
  echo "Neither Python 3 nor Node.js was found."
  echo "In Terminal, run:  xcode-select --install   (installs Python 3), then try again."
  read -n 1 -s -r -p "Press any key to close."
fi
