#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js 22 or newer and npm are required. Install Node.js, then run this script again."
  exit 1
fi

NODE_MAJOR="$(node -p "Number.parseInt(process.versions.node.split('.')[0], 10)")"
if (( NODE_MAJOR < 22 )); then
  echo "Node.js 22 or newer is required. Current version: $(node --version)"
  exit 1
fi

if [[ "$(uname -s)" == "Darwin" ]]; then
  ELECTRON_BIN="node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
else
  ELECTRON_BIN="node_modules/electron/dist/electron"
fi

if [[ ! -x "$ELECTRON_BIN" ]]; then
  echo "Installing Retro Dashboard dependencies. This requires an internet connection..."
  npm install --no-audit --no-fund
  if [[ ! -x "$ELECTRON_BIN" ]]; then
    echo "Electron did not finish installing. Check your network connection and rerun this script."
    exit 1
  fi
fi

npm start
