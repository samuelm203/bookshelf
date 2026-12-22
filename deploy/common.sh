# shellcheck shell=bash
# Shared by the scripts in this directory.

REPO_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
SETTINGS=${SETTINGS:-/etc/bookshelf.env}
DATA_DIR=${DATA_DIR:-/var/lib/bookshelf}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/bookshelf}
export DATA_DIR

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
