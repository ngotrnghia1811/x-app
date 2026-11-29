#!/usr/bin/env bash
set -euo pipefail

# Install the hub as a macOS background service (guideline section 10). Adapted from x-habit scripts/install-hub-service.sh.
#
#   scripts/install-hub-service.sh              build the web app, install and start the service
#   scripts/install-hub-service.sh --dry-run    print the plist and the steps, change nothing
#   scripts/install-hub-service.sh --uninstall  stop and remove the service
#   Add --dry-run to --uninstall to print its steps only.
#
# WHY an agent, not a daemon: it runs as the logged-in user, needs no sudo and starts at login.
# The service runs the hub from this repo folder.

# The new-app script renames x-starter. The label, the plist name and the log name come from it.
APP="x-starter"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
LABEL="com.$APP.hub"
PLIST_DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_PATH="$HOME/Library/Logs/$APP-hub.log"
DOMAIN="gui/$(id -u)"
SERVICE="$DOMAIN/$LABEL"
USAGE="Usage: scripts/install-hub-service.sh [--dry-run] [--uninstall]"

DRY=no
ACTION=install
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY=yes ;;
    --uninstall) ACTION=uninstall ;;
    --help) echo "$USAGE"; exit 0 ;;
    *) echo "Unknown option: $arg. $USAGE" >&2; exit 2 ;;
  esac
done

if [ "$ACTION" = uninstall ]; then
  echo "Uninstall the $LABEL service."
  if [ "$DRY" = yes ]; then
    echo "Dry run. Nothing changes. The uninstall does these steps:"
    echo "  1. Stop the service, if one is loaded: launchctl bootout $SERVICE"
    echo "  2. Remove $PLIST_DEST"
    exit 0
  fi
  if launchctl print "$SERVICE" > /dev/null 2>&1; then launchctl bootout "$SERVICE"; fi
  rm -f "$PLIST_DEST"
  echo "Removed. The log $LOG_PATH and the hub data stay."
  exit 0
fi

# WHY command -v: the path of node differs from Mac to Mac. The plist gets the path of this install.
NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "node is not on PATH. Install Node.js, then run this script again." >&2
  exit 1
fi
# WHY the link in node_modules: it stays right after an update of tsx.
TSX="$REPO_ROOT/packages/hub/node_modules/tsx/dist/loader.mjs"
if [ ! -f "$TSX" ]; then
  echo "tsx is missing. Run: pnpm install" >&2
  exit 1
fi
PORT="$("$NODE" "$SCRIPT_DIR/lib/hub-service.mjs" port "$REPO_ROOT/packages/hub/src/config.ts")"
PLIST="$("$NODE" "$SCRIPT_DIR/lib/hub-service.mjs" plist "$SCRIPT_DIR/hub-service.plist.template" "$LABEL" "$NODE" "$TSX" "$REPO_ROOT" "$LOG_PATH")"

echo "Label: $LABEL"
echo "Plist: $PLIST_DEST"
echo "Repo:  $REPO_ROOT"
echo "Node:  $NODE"
echo "Log:   $LOG_PATH"

if [ "$DRY" = yes ]; then
  echo
  echo "Dry run. Nothing changes. The install does these steps:"
  echo "  1. Build the web app: pnpm build"
  echo "  2. Stop the old service, if one is loaded: launchctl bootout $SERVICE"
  echo "  3. Write the plist below to $PLIST_DEST"
  echo "  4. Load it: launchctl bootstrap $DOMAIN $PLIST_DEST"
  echo "  5. Start it: launchctl kickstart -p $SERVICE"
  echo "  6. Wait until port $PORT listens"
  echo
  echo "$PLIST"
  exit 0
fi

# WHY a build here: the hub serves packages/app/dist and does not build it.
(cd "$REPO_ROOT" && pnpm build)
mkdir -p "$(dirname "$PLIST_DEST")" "$(dirname "$LOG_PATH")"
if launchctl print "$SERVICE" > /dev/null 2>&1; then launchctl bootout "$SERVICE"; fi
printf '%s\n' "$PLIST" > "$PLIST_DEST"
launchctl bootstrap "$DOMAIN" "$PLIST_DEST"
launchctl kickstart -p "$SERVICE"
# WHY a wait: tsx compiles the hub at each start, so the port opens after a moment.
for _ in $(seq 1 20); do
  if nc -z 127.0.0.1 "$PORT" 2> /dev/null; then
    echo "The hub listens on port $PORT. Log: $LOG_PATH"
    echo "Uninstall: scripts/install-hub-service.sh --uninstall"
    exit 0
  fi
  sleep 1
done
echo "The hub does not listen on port $PORT. Read the log: $LOG_PATH" >&2
exit 1
