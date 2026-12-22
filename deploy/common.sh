# shellcheck shell=bash
# Shared by the scripts in this directory.

REPO_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
SETTINGS=${SETTINGS:-/etc/bookshelf.env}
DATA_DIR=${DATA_DIR:-/var/lib/bookshelf}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/bookshelf}
IMAGE=${IMAGE:-ghcr.io/samuelm203/bookshelf}
export DATA_DIR

# Downloads the image GitHub built for a commit and makes it the one to run.
fetch_image() {
  docker pull -q "$IMAGE:$1" >/dev/null && docker tag "$IMAGE:$1" bookshelf:current && docker rmi "$IMAGE:$1" >/dev/null
}

compose() {
  docker compose --env-file "$SETTINGS" -f "$REPO_DIR/deploy/compose.yaml" "$@"
}

# Waits until the app answers, for at most two minutes.
wait_until_healthy() {
  for _ in $(seq 60); do
    curl -fs http://127.0.0.1:8080/health >/dev/null && return
    sleep 2
  done
  return 1
}
