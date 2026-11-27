#!/bin/bash
set -euo pipefail
# WHY: inherited app paths must never send a check to the live data of the user.
# Copied from x-pdf scripts/dev/cleanenv.sh:1-20 and x-browser scripts/dev/cleanenv.sh.
# Run every check and test through this script, for example: scripts/dev/cleanenv.sh pnpm test
# To set one variable for a run, set it after this script: scripts/dev/cleanenv.sh env X_STARTER_CHECK_ONLY=<row> node <script>
base="${TMPDIR:-/tmp}"
space="$(mktemp -d "${base%/}/x-starter-cleanenv.XXXXXX")"
# WHY no exec: the trap must run after the command to remove the temp folder.
trap 'rm -rf "$space"' EXIT
# WHY every X_STARTER_ variable: any of them can point the app at another folder or change its mode.
while IFS= read -r name; do
  case "$name" in
    X_STARTER_*) unset "$name" ;;
  esac
done < <(compgen -e)
# WHY: a shell that runs inside Electron sets this, and then Electron starts as plain Node.
unset ELECTRON_RUN_AS_NODE
# The test paths. Each check makes its own folders inside X_STARTER_CHECK_DIR.
export X_STARTER_CHECK_DIR="$space/check"
export X_STARTER_DATA_DIR="$space/data"
mkdir -p "$X_STARTER_CHECK_DIR" "$X_STARTER_DATA_DIR"
"$@"
