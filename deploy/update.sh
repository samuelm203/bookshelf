#!/usr/bin/env bash
# Builds and starts the newest version of main, if it is not running already.
# A version that does not start is replaced by the one before it.
set -euo pipefail
source "$(dirname "$0")/common.sh"

main() {
  local deployed_file=$DATA_DIR/.deployed latest
  git -C "$REPO_DIR" fetch -q origin main
  latest=$(git -C "$REPO_DIR" rev-parse origin/main)
  if [[ -f $deployed_file && $(<"$deployed_file") == "$latest" ]]; then
    echo "Already up to date."
    return
  fi

  git -C "$REPO_DIR" reset -q --hard "$latest"
  docker image inspect bookshelf:current >/dev/null 2>&1 && docker tag bookshelf:current bookshelf:previous
  compose build --pull app
  compose pull -q caddy
  compose up -d

  if ! wait_until_healthy; then
    echo "The new version does not start." >&2
    if docker image inspect bookshelf:previous >/dev/null 2>&1; then
      docker tag bookshelf:previous bookshelf:current
      compose up -d --no-build
      echo "The version before it is running again." >&2
    fi
    return 1
  fi

  echo "$latest" >"$deployed_file"
  docker image prune -f >/dev/null
  echo "Now running $latest"
}

# Read as a whole before it runs, because the update replaces this file.
main "$@"
exit
