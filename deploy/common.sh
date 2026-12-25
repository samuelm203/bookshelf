# shellcheck shell=bash
# Shared by the scripts in this directory.

REPO_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
SETTINGS=${SETTINGS:-/etc/bookshelf.env}
DATA_DIR=${DATA_DIR:-/var/lib/bookshelf}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/bookshelf}
IMAGE=${IMAGE:-ghcr.io/samuelm203/bookshelf}
export DATA_DIR

image_id() {
  docker image inspect -f '{{.Id}}' "$1" 2>/dev/null
}

# Downloads the image GitHub built for a commit and makes it the one to run. If it is a new one, the one before stays as
# bookshelf:previous.
fetch_image() {
  docker pull -q "$IMAGE:$1" >/dev/null || return 1
  if image_id bookshelf:current >/dev/null && [[ $(image_id "$IMAGE:$1") != "$(image_id bookshelf:current)" ]]; then
    docker tag bookshelf:current bookshelf:previous || return 1
  fi
  docker tag "$IMAGE:$1" bookshelf:current && docker rmi "$IMAGE:$1" >/dev/null
}

compose() {
  docker compose --env-file "$SETTINGS" -f "$REPO_DIR/deploy/compose.yaml" "$@"
}

# Sets one line of the settings file. Single quotes keep Compose from reading $ signs as variables.
save_setting() {
  sed -i "/^$1=/d" "$SETTINGS"
  printf "%s='%s'\n" "$1" "$2" >>"$SETTINGS"
}

# Reads what save_setting has set, or nothing.
setting() {
  sed -n "s/^$1='\(.*\)'$/\1/p" "$SETTINGS"
}

# Waits until the app answers, for at most two minutes.
wait_until_healthy() {
  for _ in $(seq 60); do
    curl -fs http://127.0.0.1:8080/health >/dev/null && return
    sleep 2
  done
  return 1
}
